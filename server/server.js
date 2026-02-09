/**
 * Forecast Agent Server
 * Implements x402 protocol for weather forecast service
 */

import express from 'express';
import cors from 'cors';
import { paymentMiddleware, x402ResourceServer } from '@x402/express';
import { ExactEvmScheme } from '@x402/evm/exact/server';
import { HTTPFacilitatorClient } from '@x402/core/server';
import { getWeatherForLocation } from './weatherData.js';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8000;

// CORS middleware - must expose PAYMENT-REQUIRED and PAYMENT-RESPONSE headers
app.use(cors({
  exposedHeaders: ['PAYMENT-REQUIRED', 'PAYMENT-RESPONSE', 'X-PAYMENT-RESPONSE']
}));
app.use(express.json());

// Your receiving wallet address (set in .env or use default for testing)
const RECIPIENT_ADDRESS = process.env.RECIPIENT_ADDRESS || '0x23792579e2979a98d12a33a85e35914079304a56';

// Facilitator URL (testnet facilitator for Base Sepolia)
const FACILITATOR_URL = process.env.FACILITATOR_URL || 'https://x402.org/facilitator';

// Create facilitator client
const facilitatorClient = new HTTPFacilitatorClient({ url: FACILITATOR_URL });

// Normalize payment header: x402/express expects X-PAYMENT, but @x402/axios sends PAYMENT-SIGNATURE
app.use((req, res, next) => {
  if (req.headers['payment-signature'] || req.headers['PAYMENT-SIGNATURE']) {
    const paymentSignature = req.headers['payment-signature'] || req.headers['PAYMENT-SIGNATURE'];
    req.headers['x-payment'] = paymentSignature;
    req.headers['X-PAYMENT'] = paymentSignature;
  }
  next();
});

// Create x402 resource server and register EVM scheme for Base Sepolia
// Base Sepolia network ID: eip155:84532 (CAIP-2 format)
let resourceServer;

try {
  resourceServer = new x402ResourceServer(facilitatorClient)
    .register('eip155:84532', new ExactEvmScheme());

  // Apply x402 payment middleware - this is the x402 protocol implementation
  // @x402/express middleware automatically:
  // 1. Checks for X-PAYMENT header on requests
  // 2. Returns 402 Payment Required if no valid payment
  // 3. Verifies payments via facilitator
  // 4. Settles payments on blockchain
  app.use(
    paymentMiddleware(
      {
        'GET /forecast': {
          accepts: [
            {
              scheme: 'exact',
              price: '$0.001', // Price in USD
              network: 'eip155:84532', // Base Sepolia (CAIP-2 format)
              payTo: RECIPIENT_ADDRESS,
            },
          ],
          description: 'Get weather forecast data for any location',
          mimeType: 'application/json',
        },
      },
      resourceServer
    )
  );
  
  console.log('✅ x402 payment middleware registered');
} catch (error) {
  console.error('❌ Failed to initialize x402 resource server:', error.message);
  if (error.errors) {
    console.error('Route configuration errors:');
    error.errors.forEach(err => {
      console.error(`  - ${err.message}`);
      if (err.reason === 'missing_facilitator') {
        console.error(`    The facilitator at ${FACILITATOR_URL} does not support scheme "${err.scheme}" on network "${err.network}"`);
        console.error('    This might mean:');
        console.error('    1. The facilitator is unreachable (network/CORS issue)');
        console.error('    2. The facilitator does not support this network/scheme combination');
        console.error('    3. You may need to use a different facilitator URL or network');
      }
    });
  }
  console.error('\n⚠️  Server will start without payment middleware.');
  console.error('   Payment functionality will not work until this is resolved.\n');
  
  // Add a simple middleware to log that payment is disabled
  app.use((req, res, next) => {
    if (req.path === '/forecast') {
      console.warn('⚠️  Payment middleware not active - request will proceed without payment');
    }
    next();
  });
}

// Forecast endpoint - only reached if payment middleware verifies payment
app.get('/forecast', (req, res) => {
  const location = req.query.location;

  if (!location) {
    return res.status(400).json({
      error: 'Missing required parameter: location'
    });
  }

  try {
    const weatherData = getWeatherForLocation(location);
    res.json({
      status: 'success',
      data: weatherData
    });
  } catch (error) {
    res.status(500).json({
      error: 'Failed to fetch weather data',
      message: error.message
    });
  }
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'Forecast Agent',
    recipient: RECIPIENT_ADDRESS,
    network: 'eip155:84532', // Base Sepolia (CAIP-2 format)
    facilitator: FACILITATOR_URL,
    paymentMiddlewareActive: resourceServer !== undefined
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Forecast Agent server running on http://localhost:${PORT}`);
  console.log(`💰 Recipient: ${RECIPIENT_ADDRESS}`);
  console.log(`🌐 Network: eip155:84532 (Base Sepolia)`);
  console.log(`📡 Facilitator: ${FACILITATOR_URL}`);
});