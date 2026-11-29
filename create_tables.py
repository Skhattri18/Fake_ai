from backend.app.database.connection import engine, Base
from backend.app.database import models

Base.metadata.create_all(bind=engine)

print("All database tables created successfully!")