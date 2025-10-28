// App.jsx
import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import './app.css'; // This now includes Tailwind directives

import {
  Bot,
  User,
  Send,
  Paperclip,
  Plus,
  Search,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquareText
} from 'lucide-react';

function App() {
  const [files, setFiles] = useState([]); // now an array
  const [uploadStatus, setUploadStatus] = useState(null);
  const [messages, setMessages] = useState([]);
  const [currentQuery, setCurrentQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [ocrEnabled, setOcrEnabled] = useState(false);

  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    setMessages([
      {
        sender: 'bot',
        text: "👋 Welcome! Upload multiple documents (PDFs, DOCX, TXT, XLSX, CSV, JPG, PNG) and ask questions about them. Toggle OCR if you want scanned PDFs/images to be OCR'd."
      }
    ]);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleFileChange = (e) => {
    const selected = Array.from(e.target.files || []);
    if (!selected.length) return;

    const allowedTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv',
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/tiff'
    ];

    const rejected = selected.filter(f => !allowedTypes.includes(f.type));
    const accepted = selected.filter(f => allowedTypes.includes(f.type));

    if (rejected.length) {
      setUploadStatus({
        message: `Some files were rejected (unsupported types): ${rejected.map(r => r.name).join(', ')}`,
        type: 'error'
      });
    }

    if (accepted.length) {
      setFiles(prev => [...prev, ...accepted]);
      setUploadStatus({
        message: `Selected ${accepted.length} file(s): ${accepted.map(a => a.name).join(', ')}`,
        type: 'info'
      });
    }

    // reset input (allows selecting same file again)
    e.target.value = null;
  };

  const removeFileAt = (idx) => {
    setFiles(prev => prev.filter((_, i) => i !== idx));
  };

  const handleUpload = async () => {
    if (!files.length) {
      setUploadStatus({ message: 'No files selected to upload.', type: 'error' });
      return;
    }
    setIsUploading(true);
    setUploadStatus({ message: 'Uploading files...', type: 'info' });

    const formData = new FormData();
    files.forEach((f) => formData.append('files', f));
    // send ocr as form field
    formData.append('ocr', ocrEnabled ? 'true' : 'false');

    try {
      const response = await fetch('http://localhost:8000/upload', {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        const data = await response.json();
        setUploadStatus({
          message: `Upload successful: ${data.filenames.join(', ')} (OCR: ${data.ocr_enabled})`,
          type: 'success'
        });
        setFiles([]); // clear selected files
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

    setMessages((prev) => [...prev, { sender: 'user', text: query }]);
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
      {/* Sidebar */}
      <div className={`flex-shrink-0 bg-white border-r border-gray-200 p-4 flex flex-col transition-all duration-300 ${isSidebarOpen ? 'w-64' : 'w-20'}`}>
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

        <button className={`flex items-center gap-2 p-2 rounded-lg text-sm font-medium mb-4 w-full justify-center ${isSidebarOpen ? 'bg-primary text-white hover:bg-primary/90' : 'hover:bg-gray-100'}`}>
          <Plus size={18} />
          <span className={`transition-opacity duration-200 ${isSidebarOpen ? 'opacity-100 inline' : 'opacity-0 absolute hidden'}`}>New Chat</span>
        </button>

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
          </nav>
        </div>

        <div className={`mt-auto pt-4 border-t border-gray-200 flex items-center gap-2 ${isSidebarOpen ? '' : 'justify-center'}`}>
            <div className="w-8 h-8 rounded-full bg-green-500 flex-shrink-0"></div>
            <span className={`text-sm font-medium ${isSidebarOpen ? 'inline' : 'hidden'}`}>Tejasvi Chandola</span>
        </div>
      </div>

      {/* Chat Window */}
      <div className="flex-1 flex flex-col h-screen">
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

        <div className="p-4 bg-white border-t border-gray-200">
          {/* Upload Status Area */}
          {uploadStatus && (
            <div className="flex items-center justify-between gap-2 mb-2 p-2 rounded-md text-sm">
              <span className={getStatusClasses(uploadStatus.type)}>{uploadStatus.message}</span>
              {files.length > 0 && (
                <button
                  onClick={handleUpload}
                  disabled={isUploading}
                  className="px-3 py-1 bg-primary text-white rounded-md text-sm font-medium hover:bg-primary/90 disabled:bg-gray-400"
                >
                  {isUploading ? <Loader2 size={16} className="animate-spin" /> : 'Upload All'}
                </button>
              )}
            </div>
          )}

          {/* Selected files preview */}
          {files.length > 0 && (
            <div className="mb-2">
              <div className="text-sm font-medium mb-1">Files to upload:</div>
              <ul className="space-y-1 text-sm">
                {files.map((f, idx) => (
                  <li key={idx} className="flex items-center gap-2">
                    <span className="truncate max-w-[60%]">{f.name}</span>
                    <button onClick={() => removeFileAt(idx)} className="text-xs text-red-600">Remove</button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-center gap-3">
            <input
              type="file"
              accept=".pdf,.docx,.txt,.xlsx,.csv,.png,.jpg,.jpeg,.tiff"
              onChange={handleFileChange}
              ref={fileInputRef}
              className="hidden"
              multiple
            />
            
            <button
              type="button"
              onClick={() => fileInputRef.current.click()}
              className="p-2 text-gray-500 hover:text-primary rounded-full hover:bg-gray-100"
              aria-label="Attach files"
            >
              <Paperclip size={20} />
            </button>

            {/* OCR toggle */}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={ocrEnabled} onChange={(e) => setOcrEnabled(e.target.checked)} />
              <span>Enable OCR</span>
            </label>

            <input
              type="text"
              placeholder="Ask anything about your uploaded documents..."
              value={currentQuery}
              onChange={(e) => setCurrentQuery(e.target.value)}
              disabled={isLoading}
              className="flex-1 px-4 py-2 border border-gray-300 rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            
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
