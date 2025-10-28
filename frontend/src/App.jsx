import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import './app.css'; // This now includes Tailwind directives

// Install these icons: npm install lucide-react
import {
  Bot,
  User,
  Send,
  Paperclip,
  Plus,
  Search,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen, // Used for the collapsed state
  MessageSquareText
} from 'lucide-react';

function App() {
  const [file, setFile] = useState(null);
  const [uploadStatus, setUploadStatus] = useState(null); 
  const [messages, setMessages] = useState([]);
  const [currentQuery, setCurrentQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  
  // State to manage the collapsible sidebar
  const [isSidebarOpen, setIsSidebarOpen] = useState(true); 

  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);

  // Initial welcome message
  useEffect(() => {
    setMessages([
      {
        sender: 'bot',
        text: "👋 Welcome! I can analyze docs, brainstorm ideas, and automate tasks. How can I help today? \n\n Please upload a document using the paperclip icon below to get started."
      }
    ]);
  }, []);

  // Scroll to the bottom of the chat window
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (!selectedFile) return;

    const allowedTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv'
    ];
    
    if (allowedTypes.includes(selectedFile.type)) {
      setFile(selectedFile);
      setUploadStatus({
        message: `Selected: ${selectedFile.name}`,
        type: 'info'
      });
    } else {
      setFile(null);
      setUploadStatus({
        message: 'Please select a PDF, DOCX, TXT, XLSX, or CSV file.',
        type: 'error'
      });
    }
  };

  const handleUpload = async () => {
    if (!file) {
      setUploadStatus({ message: 'No file selected to upload.', type: 'error' });
      return;
    }
    setIsUploading(true);
    setUploadStatus({ message: 'Uploading...', type: 'info' });
    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch('http://localhost:8000/upload', {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        setUploadStatus({
          message: 'File uploaded successfully! Ready to chat.',
          type: 'success'
        });
        setFile(null); // Clear the file after successful upload
      } else {
        const errorData = await response.json();
        setUploadStatus({
          message: `Upload failed: ${errorData.detail}`,
          type: 'error'
        });
      }
    } catch (error) {
      console.error('Upload error:', error);
      setUploadStatus({
        message: 'Upload failed: Network or server error.',
        type: 'error'
      });
    } finally {
      setIsUploading(false);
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

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let botResponse = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        botResponse += chunk;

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

  // Helper to get status colors
  const getStatusClasses = (type) => {
    switch (type) {
      case 'success': return 'bg-green-100 text-green-700';
      case 'error': return 'bg-red-100 text-red-700';
      case 'info':
      default:
        return 'bg-blue-100 text-blue-700';
    }
  };

  return (
    <div className="flex h-screen bg-gray-100 font-sans">
      {/* --- Sidebar (Collapsible) --- */}
      <div className={`flex-shrink-0 bg-white border-r border-gray-200 p-4 flex flex-col transition-all duration-300 ${isSidebarOpen ? 'w-64' : 'w-20'}`}>
        
        {/* Header/Toggle Button */}
        <div className={`flex items-center mb-4 ${isSidebarOpen ? 'justify-between' : 'justify-center'}`}>
          <div className={`flex items-center gap-2 transition-opacity duration-300 ${isSidebarOpen ? 'opacity-100' : 'opacity-0 absolute -z-10'}`}>
            <span className="text-lg font-semibold">Document Analyst</span>
          </div>
          <button 
            onClick={() => setIsSidebarOpen(!isSidebarOpen)} 
            className="p-2 rounded-lg text-gray-500 hover:bg-gray-100"
            aria-label="Toggle sidebar"
          >
            {isSidebarOpen ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}
          </button>
        </div>
        
        {/* "+ New" button */}
        <button className={`flex items-center gap-2 p-2 rounded-lg text-sm font-medium mb-4 w-full justify-center ${isSidebarOpen ? 'bg-primary text-white hover:bg-primary/90' : 'hover:bg-gray-100'}`}>
          <Plus size={18} />
          <span className={`transition-opacity duration-200 ${isSidebarOpen ? 'opacity-100 inline' : 'opacity-0 absolute hidden'}`}>New Chat</span>
        </button>

        {/* Search bar */}
        <div className={`relative mb-4 transition-all duration-300 ${isSidebarOpen ? 'opacity-100 block' : 'opacity-0 absolute -z-10'}`}>
          <input
            type="text"
            placeholder="Search conversations..."
            className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
          />
          <Search size={16} className="absolute left-2.5 top-2.5 text-gray-400" />
        </div>

        <div className="flex-grow overflow-y-auto">
          <h3 className={`text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2 ${isSidebarOpen ? 'block' : 'hidden'}`}>
            Recent
          </h3>
          <nav className="flex flex-col gap-1">
            <a href="#" className={`flex items-center p-2 rounded-lg bg-gray-100 text-sm font-medium gap-2 ${isSidebarOpen ? '' : 'justify-center'}`}>
              <MessageSquareText size={18} className="flex-shrink-0" />
              <span className={`truncate transition-opacity duration-200 ${isSidebarOpen ? 'opacity-100 inline' : 'opacity-0 absolute'}`}>Summarize market trends</span>
            </a>
            <a href="#" className={`flex items-center p-2 rounded-lg hover:bg-gray-100 text-sm font-medium text-gray-700 gap-2 ${isSidebarOpen ? '' : 'justify-center'}`}>
              <MessageSquareText size={18} className="flex-shrink-0" />
              <span className={`truncate transition-opacity duration-200 ${isSidebarOpen ? 'opacity-100 inline' : 'opacity-0 absolute'}`}>Plan a 7-day Japan trip</span>
            </a>
            <a href="#" className={`flex items-center p-2 rounded-lg hover:bg-gray-100 text-sm font-medium text-gray-700 gap-2 ${isSidebarOpen ? '' : 'justify-center'}`}>
              <MessageSquareText size={18} className="flex-shrink-0" />
              <span className={`truncate transition-opacity duration-200 ${isSidebarOpen ? 'opacity-100 inline' : 'opacity-0 absolute'}`}>Draft an email reply</span>
            </a>
          </nav>
        </div>
        
        {/* User/Settings Area at the bottom (Static Example) */}
        <div className={`mt-auto pt-4 border-t border-gray-200 flex items-center gap-2 ${isSidebarOpen ? '' : 'justify-center'}`}>
            <div className="w-8 h-8 rounded-full bg-green-500 flex-shrink-0"></div>
            <span className={`text-sm font-medium ${isSidebarOpen ? 'inline' : 'hidden'}`}>Tejasvi Chandola</span>
        </div>
      </div>

      {/* --- Chat Window --- */}
      <div className="flex-1 flex flex-col h-screen">
        
        {/* Chat Header (Upgrade button removed) */}
        <header className="flex items-center p-4 bg-white border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-full">
              <Bot size={20} className="text-primary" />
            </div>
            <div>
              <h2 className="font-semibold text-lg">Document Analyst Assistant</h2>
              <p className="text-sm text-gray-500">Professional document analysis and insights</p>
            </div>
          </div>
        </header>

        {/* Message List */}
        <div className="message-list flex-1 overflow-y-auto p-6 space-y-6">
          {messages.map((msg, index) => (
            <div key={index} className={`flex gap-3 message-bubble ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
              {msg.sender === 'bot' && (
                <div className="w-8 h-8 rounded-full bg-primary/10 flex-shrink-0 flex items-center justify-center">
                  <Bot size={18} className="text-primary" />
                </div>
              )}
              
              <div className={`prose prose-sm max-w-[70%] rounded-lg p-3 ${
                  msg.sender === 'user'
                    ? 'bg-primary text-primary-foreground rounded-br-none'
                    : 'bg-gray-200 text-gray-800 rounded-bl-none'
                }`}>
                <ReactMarkdown>{msg.text}</ReactMarkdown>
              </div>

              {msg.sender === 'user' && (
                <div className="w-8 h-8 rounded-full bg-gray-200 flex-shrink-0 flex items-center justify-center">
                  <User size={18} className="text-gray-600" />
                </div>
              )}
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>
        
        {/* Message Input Form */}
        <div className="p-4 bg-white border-t border-gray-200">
          
          {/* Upload Status Area */}
          {uploadStatus && (
            <div className="flex items-center justify-between gap-2 mb-2 p-2 rounded-md text-sm">
              <span className={getStatusClasses(uploadStatus.type)}>{uploadStatus.message}</span>
              {file && (
                <button
                  onClick={handleUpload}
                  disabled={isUploading}
                  className="px-3 py-1 bg-primary text-white rounded-md text-sm font-medium hover:bg-primary/90 disabled:bg-gray-400"
                >
                  {isUploading ? <Loader2 size={16} className="animate-spin" /> : 'Upload'}
                </button>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-center gap-3">
            {/* Hidden file input */}
            <input
              type="file"
              accept=".pdf,.docx,.txt,.xlsx,.csv"
              onChange={handleFileChange}
              ref={fileInputRef}
              className="hidden"
            />
            
            {/* Paperclip Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current.click()} // Triggers hidden input
              className="p-2 text-gray-500 hover:text-primary rounded-full hover:bg-gray-100"
              aria-label="Attach file"
            >
              <Paperclip size={20} />
            </button>

            {/* Text Input */}
            <input
              type="text"
              placeholder="Ask anything about your uploaded document..."
              value={currentQuery}
              onChange={(e) => setCurrentQuery(e.target.value)}
              disabled={isLoading}
              className="flex-1 px-4 py-2 border border-gray-300 rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            
            {/* Send Button */}
            <button
              type="submit"
              disabled={isLoading || !currentQuery.trim()}
              className="p-2 w-10 h-10 flex items-center justify-center bg-primary text-white rounded-full hover:bg-primary/90 disabled:bg-gray-400"
              aria-label="Send message"
            >
              {isLoading ? <Loader2 size={20} className="animate-spin" /> : <Send size={20} />}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default App;