FROM node:22-bookworm-slim AS frontend
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 FACADE_DATA_DIR=/var/lib/facade
COPY backend/requirements.txt backend/requirements-hosted.txt ./
RUN pip install --no-cache-dir -r requirements.txt -r requirements-hosted.txt \
    && useradd --uid 10001 --no-create-home facade \
    && install -d -o facade -g facade /var/lib/facade
COPY backend/app ./backend/app
COPY sample_data/*.jpg ./sample_data/
COPY --from=frontend /build/dist ./frontend/dist
USER facade
EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port ${PORT:-8000}"]
