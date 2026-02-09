/**
 * Mock weather data generator
 * Returns realistic weather data for any location
 */

export function generateWeatherData(location) {
    const baseTemp = Math.floor(Math.random() * 20) + 65; // 65-85°F
    
    const weatherConditions = [
      'Sunny',
      'Partly Cloudy',
      'Cloudy',
      'Rainy',
      'Clear',
      'Overcast'
    ];
    
    const currentCondition = weatherConditions[Math.floor(Math.random() * weatherConditions.length)];
    
    // Generate forecast for next 3 days
    const forecast = [];
    for (let i = 1; i <= 3; i++) {
      const dayTemp = baseTemp + Math.floor(Math.random() * 10) - 5;
      forecast.push({
        day: i === 1 ? 'Tomorrow' : `Day ${i}`,
        high: dayTemp + Math.floor(Math.random() * 5) + 2,
        low: dayTemp - Math.floor(Math.random() * 5) - 2,
        condition: weatherConditions[Math.floor(Math.random() * weatherConditions.length)]
      });
    }
    
    return {
      location: location,
      temperature: baseTemp,
      condition: currentCondition,
      humidity: Math.floor(Math.random() * 40) + 40, // 40-80%
      windSpeed: Math.floor(Math.random() * 15) + 5, // 5-20 mph
      forecast: forecast,
      timestamp: new Date().toISOString()
    };
  }
  
  export function getWeatherForLocation(location) {
    return generateWeatherData(location);
  }