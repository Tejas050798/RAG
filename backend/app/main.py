# main.py
import os
import shutil
import time
from typing import List, Optional
from fastapi import FastAPI, UploadFile, File, HTTPException, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from starlette.responses import StreamingResponse
import io

from .rag_pipeline import process_documents, get_rag_chain
from operator import itemgetter

# --- Configuration ---
UPLOAD_DIR = "temp_uploads"
# CHROMA_PATH will be dynamic per upload to avoid file locks
CURRENT_CHROMA_PATH = None
# Cached RAG chain for current uploaded set
CURRENT_RAG_CHAIN = None

# --- FastAPI App Initialization ---
app = FastAPI()

# --- CORS Configuration ---
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Pydantic Models ---
class ChatRequest(BaseModel):
    query: str
    history: list[dict] = []

# --- Helper Function ---
def cleanup_resources():
    """Removes temporary directories and resets cached resources."""
    global CURRENT_CHROMA_PATH, CURRENT_RAG_CHAIN
    if os.path.exists(UPLOAD_DIR):
        shutil.rmtree(UPLOAD_DIR)
        print(f"Removed directory: {UPLOAD_DIR}")
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    print(f"Created directory: {UPLOAD_DIR}")
    CURRENT_CHROMA_PATH = None
    CURRENT_RAG_CHAIN = None

# --- API Endpoints ---

@app.on_event("startup")
async def startup_event():
    """Clean up resources on startup."""
    cleanup_resources()

@app.post("/upload")
async def upload_files(
    files: List[UploadFile] = File(...),
    ocr: Optional[bool] = Form(False)
):
    """
    Handles multiple file upload. Cleans up old DB, saves the new files, processes them together.
    `ocr` (form boolean) toggles OCR for images / scanned PDFs.
    """
    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded.")

    allowed_extensions = {".pdf", ".docx", ".txt", ".xlsx", ".csv", ".png", ".jpg", ".jpeg", ".tiff"}
    # Validate extensions
    for f in files:
        _, ext = os.path.splitext(f.filename.lower())
        if ext not in allowed_extensions:
            raise HTTPException(status_code=400, detail=f"File {f.filename} has unsupported extension {ext}.")

    # Clean up previous database and uploads
    cleanup_resources()

    # Generate unique chroma path to avoid file locks
    global CURRENT_CHROMA_PATH
    CURRENT_CHROMA_PATH = f"chroma_db_{int(time.time())}"

    saved_paths = []
    try:
        # Save uploaded files to UPLOAD_DIR
        for uploaded in files:
            safe_name = uploaded.filename.replace("/", "_").replace("\\", "_")
            file_path = os.path.join(UPLOAD_DIR, safe_name)
            with open(file_path, "wb") as f:
                f.write(await uploaded.read())
            saved_paths.append(file_path)
            print(f"Saved upload: {file_path}")

        # Process the documents (multiple files)
        process_documents(saved_paths, db_path=CURRENT_CHROMA_PATH, ocr=ocr)

        # Initialize and cache the RAG chain for these documents
        global CURRENT_RAG_CHAIN
        chain_start = time.time()
        CURRENT_RAG_CHAIN = get_rag_chain(CURRENT_CHROMA_PATH)
        chain_time = time.time() - chain_start
        print(f"RAG chain initialized in {chain_time:.2f}s")

        filenames = [os.path.basename(p) for p in saved_paths]
        return {"status": "success", "filenames": filenames, "ocr_enabled": bool(ocr)}
    except Exception as e:
        print(f"Error processing files: {e}")
        raise HTTPException(status_code=500, detail=f"Error processing files: {str(e)}")

@app.post("/chat")
async def chat(request: ChatRequest):
    """
    Handles chat requests. Uses the cached RAG chain to generate a streaming response.
    """
    if CURRENT_RAG_CHAIN is None:
        raise HTTPException(status_code=400, detail="No document(s) uploaded yet. Please upload file(s) first.")

    try:
        print(f"Received query: {request.query}")
        print(f"History length: {len(request.history)}")

        input_data = {"question": request.query, "history": request.history}

        # Time the streaming response
        response_start = time.time()
        first_chunk = True
        total_chunks = 0

        async def stream_response():
            nonlocal first_chunk, total_chunks, response_start
            # Use astream for streaming tokens
            async for chunk in CURRENT_RAG_CHAIN.astream(input_data):
                if first_chunk:
                    first_chunk_time = time.time() - response_start
                    print(f"First chunk generated in {first_chunk_time:.2f}s")
                    first_chunk = False
                total_chunks += 1
                yield chunk

            total_time = time.time() - response_start
            print(f"Total response time: {total_time:.2f}s, chunks: {total_chunks}")

        # Return a StreamingResponse
        return StreamingResponse(stream_response(), media_type="text/plain")

    except Exception as e:
        print(f"Error during chat: {e}")
        raise HTTPException(status_code=500, detail=f"Error during chat: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
