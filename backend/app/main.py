import os
import shutil
import time
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from starlette.responses import StreamingResponse
import io

from .rag_pipeline import process_document, get_rag_chain
from operator import itemgetter

# --- Configuration ---
UPLOAD_DIR = "temp_uploads"
# CHROMA_PATH will be dynamic per upload to avoid file locks
CURRENT_CHROMA_PATH = None
# Cached RAG chain for current document
CURRENT_RAG_CHAIN = None

# --- FastAPI App Initialization ---
app = FastAPI()

# --- CORS Configuration ---
# Allows the frontend (running on localhost:3000) to communicate with this backend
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
    # Removed deletion of CHROMA_PATH to avoid file locks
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
async def upload_file(file: UploadFile = File(...)):
    """
    Handles file upload. Cleans up old DB, saves the new file, and processes it.
    """
    allowed_extensions = {".pdf", ".docx", ".txt", ".xlsx", ".csv"}
    if not any(file.filename.endswith(ext) for ext in allowed_extensions):
        raise HTTPException(status_code=400, detail="Only .pdf, .docx, .txt, .xlsx, .csv files are allowed.")
    
    # Clean up previous database and uploads
    cleanup_resources()

    # Generate unique chroma path to avoid file locks
    global CURRENT_CHROMA_PATH
    CURRENT_CHROMA_PATH = f"chroma_db_{int(time.time())}"

    file_path = os.path.join(UPLOAD_DIR, file.filename)

    try:
        # Save the uploaded file
        with open(file_path, "wb") as f:
            f.write(await file.read())

        # Process the document with the new db path
        process_document(file_path, db_path=CURRENT_CHROMA_PATH)

        # Initialize and cache the RAG chain for this document
        global CURRENT_RAG_CHAIN
        chain_start = time.time()
        CURRENT_RAG_CHAIN = get_rag_chain(CURRENT_CHROMA_PATH)
        chain_time = time.time() - chain_start
        print(f"RAG chain initialized in {chain_time:.2f}s")

        return {"status": "success", "filename": file.filename}
    except Exception as e:
        print(f"Error processing file: {e}")
        raise HTTPException(status_code=500, detail=f"Error processing file: {str(e)}")

@app.post("/chat")
async def chat(request: ChatRequest):
    """
    Handles chat requests. Uses the cached RAG chain to generate a streaming response.
    """
    if CURRENT_RAG_CHAIN is None:
        raise HTTPException(status_code=400, detail="No document has been uploaded yet. Please upload a document first.")

    try:
        print(f"Received query: {request.query}")
        print(f"History: {request.history}")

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
