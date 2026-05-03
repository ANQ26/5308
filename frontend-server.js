require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');

class FrontendServer {
  constructor() {
    this.app = express();
    this.server = http.createServer(this.app);
    this.port = process.env.FRONTEND_PORT || 3001;

    this.setupMiddleware();
    this.setupRoutes();
  }

  setupMiddleware() {
    this.app.use(express.static(path.join(__dirname, 'frontend')));
    this.app.use(express.json());
    this.app.use((req, res, next) => {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
      res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      next();
    });
  }

  setupRoutes() {
    this.app.get('/', (req, res) => {
      res.sendFile(path.join(__dirname, 'frontend', 'index.html'));
    });

    this.app.get('/api/health', (req, res) => {
      res.json({
        status: 'healthy',
        timestamp: Date.now(),
        services: {
          frontend: true
        }
      });
    });

    this.app.get('/api/config', (req, res) => {
      res.json({
        apiUrls: {
          gateway: `http://localhost:${process.env.EDGE_PORT || 8000}`,
          simulator: `http://localhost:${process.env.SIMULATOR_PORT || 8002}`,
          nlp: `http://localhost:${process.env.NLP_PORT || 8003}`,
          ai: `http://localhost:${process.env.AI_PORT || 8080}`,
          cloud: `http://localhost:${process.env.CLOUD_PORT || 3000}`
        }
      });
    });

    this.app.use((req, res, next) => {
      if (req.path.startsWith('/api')) {
        return res.status(404).json({ error: 'API endpoint not found' });
      }
      res.sendFile(path.join(__dirname, 'frontend', 'index.html'));
    });
  }

  start() {
    this.server.listen(this.port, () => {
      console.log(`🌍 Frontend Server running on port ${this.port}`);
      console.log(`🔗 Open http://localhost:${this.port} in your browser`);
      console.log(`📁 Serving static files from: ${path.join(__dirname, 'frontend')}`);
    });
  }

  stop() {
    this.server.close();
    console.log('Frontend Server stopped');
  }
}

const frontendServer = new FrontendServer();
frontendServer.start();

module.exports = FrontendServer;
