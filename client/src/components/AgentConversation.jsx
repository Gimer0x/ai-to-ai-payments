import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { x402Client, wrapAxiosWithPayment } from '@x402/axios';
import { registerExactEvmScheme } from '@x402/evm/exact/client';
import { createWalletClient, custom } from 'viem';
import { baseSepolia } from 'viem/chains';
import './AgentConversation.css';

function AgentConversation({ onComplete }) {
  const [messages, setMessages] = useState([]);
  const [location, setLocation] = useState('');
  const [stage, setStage] = useState('prompt');
  const [paymentInProgress, setPaymentInProgress] = useState(false);
  const [weatherData, setWeatherData] = useState(null);
  const [error, setError] = useState('');
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const addMessage = (agent, text, type = 'text') => {
    setMessages(prev => [...prev, { agent, text, type, timestamp: Date.now() }]);
  };

  const handleStartRequest = async () => {
    if (!location.trim()) {
      setError('Please enter a location');
      return;
    }

    setError('');
    setStage('conversation');
    setMessages([]);

    setTimeout(() => {
      addMessage('user-agent', `I need weather data for ${location}. Can you provide it?`);
    }, 500);

    setTimeout(() => {
      addMessage('weather-agent', `I can provide weather data for ${location}. However, this service requires payment via x402 protocol.`);
      addMessage('system', 'Processing payment request...', 'payment-processing');
      handlePaymentRequest();
    }, 1500);
  };

  const handlePaymentRequest = async () => {
    setPaymentInProgress(true);

    try {
      // Step 1: Check for wallet extension
      if (typeof window === 'undefined' || !window.ethereum) {
        throw new Error('Please install MetaMask or another EVM-compatible wallet.');
      }

      // Step 2: Request account access
      const accounts = await window.ethereum.request({
        method: 'eth_requestAccounts',
      });

      if (!accounts || accounts.length === 0) {
        throw new Error('No wallet accounts found. Please connect your wallet.');
      }

      // Step 3: Switch to Base Sepolia if needed
      const chainId = await window.ethereum.request({ method: 'eth_chainId' });
      const baseSepoliaChainId = `0x${baseSepolia.id.toString(16)}`;

      if (chainId !== baseSepoliaChainId) {
        try {
          await window.ethereum.request({
            method: 'wallet_switchEthereumChain',
            params: [{ chainId: baseSepoliaChainId }],
          });
        } catch (switchError) {
          if (switchError.code === 4902) {
            await window.ethereum.request({
              method: 'wallet_addEthereumChain',
              params: [{
                chainId: baseSepoliaChainId,
                chainName: 'Base Sepolia',
                nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
                rpcUrls: ['https://sepolia.base.org'],
                blockExplorerUrls: ['https://sepolia-explorer.base.org'],
              }],
            });
          } else {
            throw switchError;
          }
        }
      }

      // Step 4: Create wallet client for @x402/axios (v2 SDK)
      const walletClient = createWalletClient({
        chain: baseSepolia,
        transport: custom(window.ethereum),
      });

      const addresses = await walletClient.getAddresses();
      if (!addresses || addresses.length === 0) {
        throw new Error('No accounts found in wallet. Please connect your wallet.');
      }
      const accountAddress = addresses[0];

      // Step 5: Create x402 client and register EVM scheme
      const client = new x402Client();
      
      // Register the exact EVM scheme with the signer
      registerExactEvmScheme(client, {
        signer: {
          address: accountAddress,
          signTypedData: async (message) => {
            try {
              return await walletClient.signTypedData({
                account: accountAddress,
                domain: message.domain,
                types: message.types,
                primaryType: message.primaryType,
                message: message.message,
              });
            } catch (signError) {
              throw new Error(`Failed to sign payment: ${signError.message}`);
            }
          },
        },
      });

      // Step 6: Wrap axios with payment handling
      // @x402/axios intercepts 402 responses, creates payment, and retries automatically
      const api = wrapAxiosWithPayment(
        axios.create({
          baseURL: 'http://localhost:8000'
        }),
        client
      );

      // Step 7: Make the request - @x402/axios automatically handles 402 and payments
      addMessage('system', '🔄 Making request to weather agent...', 'payment-processing');
      
      const response = await api.get('/forecast', {
        params: { location }
      });

      setPaymentInProgress(false);
      addMessage('system', '✅ Payment successful!', 'payment-success');
      
      const weatherData = response.data?.data || response.data;
      
      if (!weatherData || !weatherData.location) {
        addMessage('system', '❌ Error: Invalid response from server', 'error');
        setError('Received invalid response from server. Please try again.');
        return;
      }
      
      setTimeout(() => {
        addMessage('weather-agent', 'Payment confirmed. Here is your weather data:', 'data');
        setWeatherData(weatherData);
        setStage('completed');
        
        setTimeout(() => {
          const weatherText = `Location: ${weatherData.location}\nTemperature: ${weatherData.temperature}°F\nCondition: ${weatherData.condition}\nHumidity: ${weatherData.humidity}%\nWind Speed: ${weatherData.windSpeed} mph`;
          addMessage('weather-agent', weatherText, 'weather-data');
        }, 500);
      }, 1000);

    } catch (err) {
      setPaymentInProgress(false);
      
      // Handle specific x402 payment errors
      if (err.code === 403 || err.name === 'i' || (err.response?.status === 402 && err.code === 403)) {
        let errorMessage = 'Payment was rejected by the facilitator. ';
        errorMessage += 'Possible reasons: ';
        errorMessage += '1. Insufficient USDC balance in your wallet, ';
        errorMessage += '2. Invalid payment signature, ';
        errorMessage += '3. Payment authorization expired or not yet valid, ';
        errorMessage += '4. Facilitator configuration issue.';
        
        if (err.message) {
          errorMessage += ` Details: ${err.message}`;
        }
        
        addMessage('system', '❌ Payment rejected by facilitator (403).', 'payment-error');
        setError(errorMessage);
      } else if (err.response?.status === 402) {
        addMessage('system', '❌ Payment failed. @x402/axios could not complete the payment.', 'payment-error');
        setError('Payment required but could not be completed. Check your wallet balance and network.');
      } else {
        addMessage('system', `❌ Error: ${err.message || 'Failed to fetch weather data'}`, 'error');
        setError(err.message || 'Failed to fetch weather data');
      }
    }
  };

  const handleNewRequest = () => {
    setStage('prompt');
    setLocation('');
    setMessages([]);
    setWeatherData(null);
    setError('');
    onComplete?.();
  };

  if (stage === 'prompt') {
    return (
      <div className="conversation-card">
        <h2>Request Weather Data from the Weather Agent</h2>
        <p className="card-description">
          Enter a location to start an AI-to-AI conversation with the weather agent. The agent will request payment via x402 protocol before providing the data.
        </p>
        <div className="location-form">
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g., New York, NY or San Francisco, CA"
            onKeyDown={(e) => e.key === 'Enter' && handleStartRequest()}
          />
          <button
            type="button"
            className="start-button"
            onClick={handleStartRequest}
            disabled={paymentInProgress}
          >
            Start Request
          </button>
        </div>
        {error && <p className="error-text">{error}</p>}
      </div>
    );
  }

  return (
    <div className="conversation-card">
      <h2>Request Weather Data from the Weather Agent</h2>
      <div className="messages-container">
        {messages.map((msg, i) => (
          <div key={i} className={`message ${msg.agent} ${msg.type}`}>
            {msg.text}
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>
      {error && <p className="error-text">{error}</p>}
      {stage === 'completed' && (
        <button type="button" className="new-request-button" onClick={handleNewRequest}>
          New Request
        </button>
      )}
    </div>
  );
}

export default AgentConversation;