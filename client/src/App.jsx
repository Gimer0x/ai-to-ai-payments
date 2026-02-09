import React, { useState } from 'react';
import AgentConversation from './components/AgentConversation';
import './App.css';

function App() {
  const [requestKey, setRequestKey] = useState(0);

  const handleNewRequest = () => {
    setRequestKey(prev => prev + 1);
  };

  return (
    <div className="app">
      <header className="app-header">
        <h1>☀️ Weather Agent - x402 Payment Demo</h1>
        <p>Test AI-to-AI payments with the x402 protocol</p>
      </header>

      <main className="app-main">
        <AgentConversation key={requestKey} onComplete={handleNewRequest} />
      </main>

      <footer className="app-footer">
        <p>
          Built with <a href="https://x402.org" target="_blank" rel="noopener noreferrer">x402 protocol</a>
        </p>
      </footer>
    </div>
  );
}

export default App;