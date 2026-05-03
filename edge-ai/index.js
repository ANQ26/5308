require('dotenv').config();
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const LightweightModel = require('./lightweight-model');

class EdgeAIService {
  constructor() {
    this.app = express();
    this.server = http.createServer(this.app);
    this.wss = new WebSocket.Server({ server: this.server });
    this.port = process.env.AI_PORT || 8080;

    this.model = new LightweightModel();
    this.contextCache = new Map();

    this.setupMiddleware();
    this.setupRoutes();
    this.setupWebSocket();
    this.initializeModel();
  }

  setupMiddleware() {
    this.app.use(express.json());
    this.app.use((req, res, next) => {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
      res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      next();
    });
  }

  setupRoutes() {
    const router = express.Router();

    router.get('/health', (req, res) => {
      res.json({ 
        status: 'healthy', 
        modelReady: this.model.modelReady,
        stats: this.model.getStatistics(),
        timestamp: Date.now()
      });
    });

    router.post('/infer/nlp', async (req, res) => {
      try {
        const { command, context } = req.body;
        
        if (!command) {
          return res.status(400).json({ error: 'Command is required' });
        }

        const result = await this.model.inferNaturalLanguageCommand(command, context);
        res.json(result);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    router.post('/infer/proposal', (req, res) => {
      try {
        const context = req.body;
        const proposal = this.model.generateCarbonOptimizationProposal(context);
        res.json(proposal);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    router.post('/infer/advice', (req, res) => {
      try {
        const { userProfile, context } = req.body;
        const advice = this.model.generatePersonalizedAdvice(userProfile || {}, context || {});
        res.json(advice);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    router.post('/context/update', (req, res) => {
      const { key, data } = req.body;
      if (key) {
        this.contextCache.set(key, { ...data, timestamp: Date.now() });
      }
      res.json({ success: true, cachedKeys: this.contextCache.size });
    });

    router.get('/context/:key', (req, res) => {
      const data = this.contextCache.get(req.params.key);
      if (!data) {
        return res.status(404).json({ error: 'Context not found' });
      }
      res.json(data);
    });

    router.get('/stats', (req, res) => {
      res.json({
        model: this.model.getStatistics(),
        contextCache: {
          size: this.contextCache.size,
          keys: Array.from(this.contextCache.keys())
        }
      });
    });

    this.app.use('/api/v1/ai', router);
  }

  setupWebSocket() {
    this.wss.on('connection', (ws) => {
      console.log('WebSocket client connected to AI service');

      ws.on('message', (message) => {
        try {
          const data = JSON.parse(message);
          this.handleWebSocketMessage(ws, data);
        } catch (error) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON' }));
        }
      });

      ws.on('close', () => {
        console.log('WebSocket client disconnected from AI service');
      });
    });
  }

  async handleWebSocketMessage(ws, data) {
    switch (data.type) {
      case 'nlp_infer':
        try {
          const result = await this.model.inferNaturalLanguageCommand(data.command, data.context);
          ws.send(JSON.stringify({ 
            type: 'nlp_result', 
            requestId: data.requestId,
            result 
          }));
        } catch (error) {
          ws.send(JSON.stringify({ 
            type: 'error', 
            requestId: data.requestId,
            message: error.message 
          }));
        }
        break;

      case 'generate_proposal':
        try {
          const proposal = this.model.generateCarbonOptimizationProposal(data.context);
          ws.send(JSON.stringify({
            type: 'proposal_result',
            requestId: data.requestId,
            proposal
          }));
        } catch (error) {
          ws.send(JSON.stringify({
            type: 'error',
            requestId: data.requestId,
            message: error.message
          }));
        }
        break;

      case 'generate_advice':
        try {
          const advice = this.model.generatePersonalizedAdvice(
            data.userProfile || {},
            data.context || {}
          );
          ws.send(JSON.stringify({
            type: 'advice_result',
            requestId: data.requestId,
            advice
          }));
        } catch (error) {
          ws.send(JSON.stringify({
            type: 'error',
            requestId: data.requestId,
            message: error.message
          }));
        }
        break;

      case 'subscribe':
        this.addSubscription(ws, data.channel);
        ws.send(JSON.stringify({ type: 'subscribed', channel: data.channel }));
        break;

      case 'unsubscribe':
        this.removeSubscription(ws, data.channel);
        ws.send(JSON.stringify({ type: 'unsubscribed', channel: data.channel }));
        break;

      default:
        ws.send(JSON.stringify({ type: 'error', message: 'Unknown message type' }));
    }
  }

  addSubscription(ws, channel) {
    if (!this.subscriptions) {
      this.subscriptions = new Map();
    }
    if (!this.subscriptions.has(channel)) {
      this.subscriptions.set(channel, new Set());
    }
    this.subscriptions.get(channel).add(ws);
  }

  removeSubscription(ws, channel) {
    if (this.subscriptions && this.subscriptions.has(channel)) {
      this.subscriptions.get(channel).delete(ws);
    }
  }

  broadcast(channel, message) {
    if (!this.subscriptions || !this.subscriptions.has(channel)) return;

    const subscribers = this.subscriptions.get(channel);
    subscribers.forEach(ws => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(message));
      }
    });
  }

  async initializeModel() {
    try {
      await this.model.initialize();
      
      this.model.on('model:ready', () => {
        console.log('AI Model is ready for inference');
      });

      this.model.on('proposal:generated', (proposal) => {
        this.broadcast('proposals', {
          type: 'new_proposal',
          data: proposal
        });
      });

      this.model.on('nlp:parsed', (result) => {
        this.broadcast('nlp', {
          type: 'nlp_parsed',
          data: result
        });
      });

      this.model.on('advice:generated', (advice) => {
        this.broadcast('advice', {
          type: 'new_advice',
          data: advice
        });
      });

    } catch (error) {
      console.error('Failed to initialize AI model:', error);
    }
  }

  start() {
    this.server.listen(this.port, () => {
      console.log(`Edge AI Service running on port ${this.port}`);
      console.log(`API available at http://localhost:${this.port}/api/v1/ai`);
    });
  }
}

const aiService = new EdgeAIService();
aiService.start();

module.exports = EdgeAIService;
