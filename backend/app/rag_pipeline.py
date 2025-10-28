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
from langchain_core.runnables import RunnablePassthrough, RunnableLambda
from langchain_core.documents import Document
from operator import itemgetter

# --- Configuration ---
CHROMA_PATH = "chroma_db"
EMBEDDING_MODEL = "all-MiniLM-L6-v2"
LLM_MODEL = "llama3:8b" # Make sure you have run `ollama pull llama3:8b`

# --- Helper Functions ---

def format_docs(docs):
    """Helper function to format retrieved documents into a string."""
    return "\n\n".join(doc.page_content for doc in docs)

def format_history(history):
    """Helper function to format chat history into a string. Limits to last 4 messages (2 exchanges)."""
    if not history:
        return ""
    # Filter out '...' messages and take last 6 messages (approx 3 exchanges)
    filtered = [msg for msg in history if msg['text'] != '...'][-6:]
    return "\n".join([f"{msg['sender'].capitalize()}: {msg['text']}" for msg in filtered])

# --- Core RAG Functions ---

def get_loader(file_path):
    """Returns the appropriate loader based on file extension."""
    _, ext = os.path.splitext(file_path)
    ext = ext.lower()
    if ext == ".pdf":
        return PyPDFLoader(file_path)
    elif ext == ".docx":
        # Use python-docx to read the document
        doc = DocxDocument(file_path)
        text = '\n'.join([paragraph.text for paragraph in doc.paragraphs])
        return [Document(page_content=text)]
    elif ext == ".txt":
        return TextLoader(file_path)
    elif ext == ".csv":
        return CSVLoader(file_path)
    elif ext == ".xlsx":
        # For Excel, read with pandas and create a Document
        df = pd.read_excel(file_path)
        text = df.to_string(index=False)
        return [Document(page_content=text)]
    else:
        raise ValueError(f"Unsupported file type: {ext}")

def process_document(file_path, db_path):
    """
    Loads, splits, and embeds a document, then stores it in ChromaDB.
    """
    print(f"Loading document: {file_path}")
    loader = get_loader(file_path)
    if isinstance(loader, list):
        documents = loader  # For Excel, it's already a list of Documents
    else:
        documents = loader.load()
    
    print("Splitting document...")
    text_splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)
    chunks = text_splitter.split_documents(documents)
    
    print("Initializing embeddings model...")
    embeddings = HuggingFaceEmbeddings(model_name=EMBEDDING_MODEL)
    
    print("Creating and persisting vector store...")
    # Create a new Chroma database from the document chunks
    db = Chroma.from_documents(
        chunks,
        embeddings,
        persist_directory=db_path
    )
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
    retriever = vectorstore.as_retriever(search_kwargs={"k": 3}) # Retrieve top 3 chunks for faster context retrieval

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

    Context (from the uploaded document):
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
