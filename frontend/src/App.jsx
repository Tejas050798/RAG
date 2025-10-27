import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import './app.css';

function App() {
  const [file, setFile] = useState(null);
  const [uploadStatus, setUploadStatus] = useState('No file uploaded.');
  const [messages, setMessages] = useState([]);
  const [currentQuery, setCurrentQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef(null); // Ref to scroll to bottom

  // Initial welcome message
  useEffect(() => {
    setMessages([
      {
        sender: 'bot',
        text: "👋 Welcome! Upload a document and ask me anything about it. I'm here to help you understand and analyze your files. You can ask questions, request summaries, or explore key insights!"
      }
    ]);
  }, []);

  // Scroll to the bottom of the chat window when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    const allowedTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv'
    ];
    if (selectedFile && allowedTypes.includes(selectedFile.type)) {
      setFile(selectedFile);
      setUploadStatus(`Selected file: ${selectedFile.name}`);
    } else {
      setFile(null);
      setUploadStatus('Please select a PDF, DOCX, TXT, XLSX, or CSV file.');
    }
  };

  const handleUpload = async () => {
    if (!file) {
      setUploadStatus('No file selected to upload.');
      return;
    }
    setUploadStatus('Uploading...');
    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch('http://localhost:8000/upload', {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        setUploadStatus('File uploaded successfully! Ready to chat.');
      } else {
        const errorData = await response.json();
        setUploadStatus(`Upload failed: ${errorData.detail}`);
      }
    } catch (error) {
      console.error('Upload error:', error);
      setUploadStatus('Upload failed: Network or server error.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!currentQuery.trim() || isLoading) return;

    const query = currentQuery.trim();
    setCurrentQuery('');
    setIsLoading(true);

    // Add user message
    setMessages((prev) => [...prev, { sender: 'user', text: query }]);

    // Add initial bot "thinking" message
    setMessages((prev) => [...prev, { sender: 'bot', text: '...' }]);

    try {
      const response = await fetch('http://localhost:8000/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: query, history: messages }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || 'Chat API error');
      }

      // Handle the streaming response
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let botResponse = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        botResponse += chunk;

        // Update the last message (the bot's message)
        setMessages((prev) => [
          ...prev.slice(0, -1),
          { sender: 'bot', text: botResponse },
        ]);
      }
    } catch (error) {
      console.error('Chat error:', error);
      setMessages((prev) => [
        ...prev.slice(0, -1),
        { sender: 'bot', text: `Error: ${error.message}` },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <header className="app-header">
        <h1>Document Analyzer Assistant</h1>
        <p>Upload documents & get intelligent answers powered by AI</p>
      </header>
      <div className="App">
        <div className="sidebar">
          <h2>Upload Document</h2>
          <input type="file" accept=".pdf,.docx,.txt,.xlsx,.csv" onChange={handleFileChange} />
          <button onClick={handleUpload} disabled={!file}>
            Upload File
          </button>
          <p className="status">{uploadStatus}</p>
        </div>

        <div className="chat-window">
          <div className="message-list">
            {messages.map((msg, index) => (
              <div key={index} className={`message ${msg.sender}`}>
                <ReactMarkdown>{msg.text}</ReactMarkdown>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>
          <form className="message-form" onSubmit={handleSubmit}>
            <input
              type="text"
              placeholder="Ask a question about your document..."
              value={currentQuery}
              onChange={(e) => setCurrentQuery(e.target.value)}
              disabled={isLoading}
            />
            <button type="submit" disabled={isLoading}>
              {isLoading ? '...' : 'Send'}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}

export default App;
