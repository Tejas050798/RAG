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
    """Removes temporary directories."""
    if os.path.exists(UPLOAD_DIR):
        shutil.rmtree(UPLOAD_DIR)
        print(f"Removed directory: {UPLOAD_DIR}")
    # Removed deletion of CHROMA_PATH to avoid file locks
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    print(f"Created directory: {UPLOAD_DIR}")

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

        return {"status": "success", "filename": file.filename}
    except Exception as e:
        print(f"Error processing file: {e}")
        raise HTTPException(status_code=500, detail=f"Error processing file: {str(e)}")

@app.post("/chat")
async def chat(request: ChatRequest):
    """
    Handles chat requests. Uses the RAG chain to generate a streaming response.
    """
    if CURRENT_CHROMA_PATH is None or not os.path.exists(CURRENT_CHROMA_PATH):
         raise HTTPException(status_code=400, detail="No document has been uploaded yet. Please upload a document first.")

    try:
        print(f"Received query: {request.query}")
        print(f"History: {request.history}")
        rag_chain = get_rag_chain(CURRENT_CHROMA_PATH)

        input_data = {"question": request.query, "history": request.history}

        async def stream_response():
            # Use astream for streaming tokens
            async for chunk in rag_chain.astream(input_data):
                yield chunk

        # Return a StreamingResponse
        return StreamingResponse(stream_response(), media_type="text/plain")
        
    except Exception as e:
        print(f"Error during chat: {e}")
        raise HTTPException(status_code=500, detail=f"Error during chat: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
