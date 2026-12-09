FROM python:3.14-slim

WORKDIR /app

COPY server.py .
COPY static ./static

ENV PORT=8080
ENV DATA_ROOT=/app/storage

RUN mkdir -p /app/storage/uploads /app/storage/data

VOLUME ["/app/storage"]
EXPOSE 8080

CMD ["python", "server.py"]
