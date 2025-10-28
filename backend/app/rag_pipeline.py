# rag_pipeline.py
import os
import pandas as pd
from docx import Document as DocxDocument
from langchain_community.document_loaders import PyPDFLoader, TextLoader, CSVLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_chroma import Chroma
from langchain_ollama import ChatOllama
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser
from langchain_core.runnables import RunnableLambda
from langchain_core.documents import Document
from operator import itemgetter

# optional OCR libs
try:
    from pdf2image import convert_from_path
    from PIL import Image
    import pytesseract
    OCR_AVAILABLE = True
except Exception:
    OCR_AVAILABLE = False
    # We'll still run, but OCR won't be available unless those libs are installed.

# --- Configuration ---
CHROMA_PATH = "chroma_db"
EMBEDDING_MODEL = "all-MiniLM-L6-v2"
LLM_MODEL = "llama3:8b"  # Make sure you have run `ollama pull llama3:8b`
pytesseract.pytesseract.tesseract_cmd = r"C:\Program Files\Tesseract-OCR\tesseract.exe"

# --- Helper Functions ---

def format_docs(docs):
    """Helper function to format retrieved documents into a string, ensuring diversity across sources."""
    # Group documents by source to ensure representation from all files
    source_groups = {}
    for doc in docs:
        source = doc.metadata.get('source', 'unknown')
        if source not in source_groups:
            source_groups[source] = []
        source_groups[source].append(doc.page_content)

    # Take up to 3 chunks per source to ensure diversity
    formatted_chunks = []
    for source, chunks in source_groups.items():
        formatted_chunks.extend(chunks[:3])  # Limit to 3 chunks per source

    return "\n\n".join(formatted_chunks)

def format_history(history):
    """Helper function to format chat history into a string. Limits to last 4 messages (2 exchanges)."""
    if not history:
        return ""
    filtered = [msg for msg in history if msg.get('text') != '...'][-6:]
    return "\n".join([f"{msg.get('sender','user').capitalize()}: {msg.get('text','')}" for msg in filtered])

def ocr_image_to_text(image_path):
    """Run pytesseract OCR on an image and return text."""
    if not OCR_AVAILABLE:
        raise RuntimeError("OCR libraries (pytesseract/pdf2image/Pillow) not available.")
    img = Image.open(image_path)
    text = pytesseract.image_to_string(img)
    return text

def ocr_pdf_to_text(pdf_path, dpi=200):
    """Convert PDF to images and OCR each page, returning combined text."""
    if not OCR_AVAILABLE:
        raise RuntimeError("OCR libraries (pytesseract/pdf2image/Pillow) not available.")
    pages = convert_from_path(pdf_path, dpi=dpi)
    texts = []
    for page in pages:
        texts.append(pytesseract.image_to_string(page))
    return "\n\n".join(texts)

# --- Core RAG Functions ---

def get_loader_for_path(file_path, prefer_ocr=False):
    """Return a list of Document objects for the given file path. prefer_ocr tries OCR for images/scanned PDF."""
    base_name = os.path.basename(file_path)
    _, ext = os.path.splitext(file_path)
    ext = ext.lower()

    if ext == ".pdf":
        # Try to load PDF text normally first; if empty and OCR enabled, fallback to OCR
        try:
            loader = PyPDFLoader(file_path)
            pages = loader.load()
            # if loader produced text content (some pages may be empty for scanned PDFs)
            non_empty = [p for p in pages if p.page_content and p.page_content.strip()]
            if non_empty:
                # Add metadata to each document
                for doc in non_empty:
                    doc.metadata['source'] = base_name
                return non_empty
            elif prefer_ocr:
                print(f"No extractable text detected in {file_path}. Falling back to OCR for PDF.")
                text = ocr_pdf_to_text(file_path)
                return [Document(page_content=text, metadata={'source': base_name})]
            else:
                # Add metadata to remaining pages too
                for doc in pages:
                    doc.metadata['source'] = base_name
                return pages
        except Exception as e:
            # Fallback to OCR if available & requested
            if prefer_ocr:
                print(f"PyPDFLoader failed for {file_path} ({e}). Trying OCR fallback.")
                text = ocr_pdf_to_text(file_path)
                return [Document(page_content=text, metadata={'source': base_name})]
            raise

    elif ext == ".docx":
        doc = DocxDocument(file_path)
        text = '\n'.join([paragraph.text for paragraph in doc.paragraphs])
        return [Document(page_content=text, metadata={'source': base_name})]

    elif ext == ".txt":
        docs = loader = TextLoader(file_path, encoding="utf-8").load()
        for doc in docs:
            doc.metadata['source'] = base_name
        return docs

    elif ext == ".csv":
        docs = CSVLoader(file_path).load()
        for doc in docs:
            doc.metadata['source'] = base_name
        return docs

    elif ext in (".xls", ".xlsx"):
        df = pd.read_excel(file_path)
        text = df.to_string(index=False)
        return [Document(page_content=text, metadata={'source': base_name})]

    elif ext in (".png", ".jpg", ".jpeg", ".tiff", ".bmp"):
        # For images, use OCR if available
        if OCR_AVAILABLE:
            text = ocr_image_to_text(file_path)
            return [Document(page_content=text, metadata={'source': base_name})]
        else:
            raise ValueError("Image files require OCR libraries (pytesseract/pdf2image/Pillow) but they are not available.")

    else:
        raise ValueError(f"Unsupported file type: {ext}")

def process_documents(file_paths, db_path, ocr: bool = False):
    """
    Loads, splits, and embeds multiple documents, then stores them in ChromaDB.
    - file_paths: list of filesystem paths
    - db_path: directory for chroma persistence
    - ocr: if True, try OCR fallback on scanned files/images
    """
    all_documents = []
    print(f"Processing {len(file_paths)} files...")

    for fp in file_paths:
        print(f"Loading: {fp}")
        try:
            docs = get_loader_for_path(fp, prefer_ocr=bool(ocr))
            # loader may return a list of Document or an iterable
            if isinstance(docs, list):
                all_documents.extend(docs)
            else:
                # assume iterable with load() result
                all_documents.extend(list(docs))
        except Exception as e:
            print(f"Failed to load {fp}: {e}")
            # skip problematic file but continue with others
            continue

    if not all_documents:
        raise ValueError("No documents were successfully loaded.")

    # Create text chunks with better semantic separation
    print("Splitting documents into chunks...")
    text_splitter = RecursiveCharacterTextSplitter(
        chunk_size=1200,
        chunk_overlap=300,
        separators=[
            "\n\n## ",  # Headers
            "\n\n# ",   # Headers
            "\n\n",     # Paragraphs
            "\n",       # Lines
            ". ",       # Sentences
            " ",        # Words
            ""          # Characters
        ]
    )
    chunks = text_splitter.split_documents(all_documents)

    print(f"Created {len(chunks)} chunks. Initializing embeddings model...")
    embeddings = HuggingFaceEmbeddings(model_name=EMBEDDING_MODEL)

    print(f"Persisting vector store to: {db_path}")
    # Initialize or load existing Chroma DB
    if os.path.exists(db_path) and os.listdir(db_path):
        db = Chroma(persist_directory=db_path, embedding_function=embeddings)
        print("Existing Chroma DB found. Adding new documents...")
        db.add_documents(chunks)
    else:
        print("No existing Chroma DB found. Creating new one...")
        db = Chroma.from_documents(chunks, embeddings, persist_directory=db_path)

    print(f"✅ Successfully added {len(chunks)} chunks from {len(file_paths)} documents.")

    print("Document processing complete.")
    return True

def get_rag_chain(db_path):
    """
    Creates and returns a RAG chain for answering questions.
    """
    print("Initializing components for RAG chain...")

    # 1. Load persisted vector store
    print(f"Loading vector store from: {db_path}")
    embeddings = HuggingFaceEmbeddings(model_name=EMBEDDING_MODEL)
    vectorstore = Chroma(
        persist_directory=db_path,
        embedding_function=embeddings
    )
    retriever = vectorstore.as_retriever(search_kwargs={"k": 30})  # Retrieve top 30 chunks for diversity

    # 2. Initialize the LLM
    print(f"Initializing LLM: {LLM_MODEL}")
    llm = ChatOllama(model=LLM_MODEL, temperature=0)

    # 3. Create the prompt template
    template = """
    You are an experienced document analyst and helpful assistant specializing in analyzing uploaded documents.
    Your role is to provide accurate, insightful answers based on the document's content.

    Key Guidelines:
    - Answer based ONLY on the provided context from the document. If information isn't in the context, say "I don't have that information in the uploaded document."
    - Be comprehensive yet concise - provide detailed explanations when needed, but don't add unnecessary filler.
    - Use the document structure (sections, headings, data) to inform your responses.
    - For data-heavy queries, present information in structured formats when appropriate (bullet points, lists).
    - Maintain a professional, analytical tone that's conversational with users.
    - If the query asks for summarization, key points, or analysis, provide structured responses.
    - Reference specific parts of the document where relevant (e.g., "According to section X of the document...").

    Context (from the uploaded documents):
    {context}

    Previous Conversation:
    {history}

    User Question:
    {question}

    Analysis:
    """
    prompt = ChatPromptTemplate.from_template(template)

    # 4. Create the RAG chain using LCEL (LangChain Expression Language)
    print("Creating RAG chain...")
    rag_chain = (
        {"context": itemgetter("question") | retriever | format_docs, "question": itemgetter("question"), "history": itemgetter("history") | RunnableLambda(format_history)}
        | prompt
        | llm
        | StrOutputParser()
    )

    print("RAG chain created successfully.")
    return rag_chain
