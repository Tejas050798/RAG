# Simple RAG Chat Application

This is a simple, non-production RAG (Retrieval-Augmented Generation) system.
It allows you to upload a PDF document and ask questions about it using an open-source LLM.

**Backend:** Python (FastAPI)
**Frontend:** Node.js (React)
**Vector DB:** ChromaDB (runs locally)
**LLM:** Ollama (e.g., `llama3:8b`)

---

## **Prerequisites**

You **MUST** install these tools before starting:

1.  **Python 3.9+**
2.  **Node.js and npm** (LTS version)
3.  **Ollama:**
    * Download and install from [https://ollama.com/](https://ollama.com/)
    * After installation, run this command in your terminal to pull the language model:
        ```bash
        ollama pull llama3:8b
        ```
    * **Ollama must be running in the background** for the chat to work.
4.  **Tesseract OCR (for image/PDF OCR support):**
    * Download the Windows installer from [https://github.com/UB-Mannheim/tesseract/wiki](https://github.com/UB-Mannheim/tesseract/wiki)
    * Install it and ensure it's added to your system's PATH environment variable
    * This enables processing of scanned PDFs and images

---

## **How to Run**

You will need two separate terminal windows.

### **Terminal 1: Run the Backend (Python)**

1.  Navigate to the `backend` folder:
    ```bash
    cd backend
    ```

2.  Create and activate a virtual environment:
    * **Mac/Linux:**
        ```bash
        python3 -m venv venv
        source venv/bin/activate
        ```
    * **Windows:**
        ```bash
        python -m venv venv
        .\venv\Scripts\activate
        ```

3.  Install the required Python packages:
    ```bash
    pip install -r requirements.txt
    ```

4.  Start the FastAPI server:
    ```bash
    uvicorn app.main:app --reload
    ```

    The backend will now be running at `http://localhost:8000`.

### **Terminal 2: Run the Frontend (React)**

1.  Navigate to the `frontend` folder:
    ```bash
    cd frontend
    ```

2.  Install the required Node.js packages:
    ```bash
    npm install
    ```

3.  Start the React development server:
    ```bash
    npm start
    ```

    Your browser should automatically open to `http://localhost:3000`.

---

## **How to Use**

1.  Go to `http://localhost:3000` in your browser.
2.  On the left, click "Choose File" and select a **PDF, DOCX, text file, or image**.
3.  Enable the "OCR" checkbox if uploading scanned PDFs or images for text extraction.
4.  Click the "Upload" button.
5.  Wait for the status to change to "File uploaded successfully!".
6.  You can now type questions about your document in the chat box and press Send.
