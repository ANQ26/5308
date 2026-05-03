require('dotenv').config();
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const CarbonIntensityService = require('./carbon-intensity-service');
const UserBehaviorAnalyzer = require('./user-behavior-analyzer');
const GlobalOptimizer = require('./global-optimizer');

class CloudService {
  constructor() {
    this.app = express();
    this.server = http.createServer(this.app);
    this.wss = new WebSocket.Server({ server: this.server });
    this.port = process.env.CLOUD_PORT || 3000;

    this.carbonService = new CarbonIntensityService();
    this.behaviorAnalyzer = new UserBehaviorAnalyzer();
    this.optimizer = new GlobalOptimizer(this.carbonService, this.behaviorAnalyzer);

    this.edgeGateways = new Map();
    this.setupMiddleware();
    this.setupRoutes();
    this.setupWebSocket();
    this.initializeServices();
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
        timestamp: Date.now(),
        carbonIntensity: this.carbonService.currentIntensity
      });
    });

    router.get('/carbon/current', async (req, res) => {
      const intensity = this.carbonService.currentIntensity || await this.carbonService.getCurrentIntensity();
      res.json(intensity);
    });

    router.get('/carbon/forecast', async (req, res) => {
      const periods = parseInt(req.query.periods) || 24;
      const forecast = await this.carbonService.getForecast(periods);
      res.json({ forecast, count: forecast.length });
    });

    router.get('/carbon/low-window', (req, res) => {
      const duration = parseInt(req.query.duration) || 60;
      const window = this.carbonService.getLowCarbonWindow(duration);
      if (!window) {
        return res.status(404).json({ error: 'No low carbon window found' });
      }
      res.json(window);
    });

    router.post('/behavior/record', (req, res) => {
      const { deviceId, action, context } = req.body;
      const record = this.behaviorAnalyzer.recordDeviceUsage(deviceId, action, context);
      res.status(201).json(record);
    });

    router.get('/behavior/patterns', (req, res) => {
      const deviceId = req.query.deviceId;
      const patterns = this.behaviorAnalyzer.analyzeUsagePatterns(deviceId);
      res.json({ patterns, count: patterns.length });
    });

    router.get('/behavior/suggestions', (req, res) => {
      const suggestions = this.behaviorAnalyzer.generatePersonalizedSuggestions();
      res.json({ suggestions, count: suggestions.length });
    });

    router.get('/behavior/stats', (req, res) => {
      const days = parseInt(req.query.days) || 7;
      const stats = this.behaviorAnalyzer.getUsageStatistics(days);
      res.json(stats);
    });

    router.get('/preferences', (req, res) => {
      res.json(this.behaviorAnalyzer.getUserPreferences());
    });

    router.put('/preferences', (req, res) => {
      const preferences = this.behaviorAnalyzer.updateUserPreferences(req.body);
      res.json(preferences);
    });

    router.post('/optimization/run', (req, res) => {
      const context = req.body;
      const recommendations = this.optimizer.runGlobalOptimization(context);
      res.json({ 
        recommendations, 
        count: recommendations.length,
        timestamp: Date.now()
      });
    });

    router.post('/optimization/:id/accept', (req, res) => {
      const optimization = this.optimizer.acceptOptimization(req.params.id);
      if (!optimization) {
        return res.status(404).json({ error: 'Optimization not found' });
      }
      res.json(optimization);
    });

    router.post('/optimization/:id/reject', (req, res) => {
      const optimization = this.optimizer.rejectOptimization(req.params.id);
      if (!optimization) {
        return res.status(404).json({ error: 'Optimization not found' });
      }
      res.json(optimization);
    });

    router.get('/optimization/history', (req, res) => {
      const status = req.query.status;
      const history = this.optimizer.getOptimizationHistory(status);
      res.json({ history, count: history.length });
    });

    router.get('/optimization/savings', (req, res) => {
      const summary = this.optimizer.getCarbonSavingsSummary();
      res.json(summary);
    });

    router.get('/optimization/scheduled', (req, res) => {
      const tasks = this.optimizer.getScheduledTasks();
      res.json({ tasks, count: tasks.length });
    });

    router.post('/optimization/schedule', (req, res) => {
      const task = this.optimizer.scheduleOptimizationTask(req.body);
      res.status(201).json(task);
    });

    router.post('/gateway/register', (req, res) => {
      const { gatewayId, metadata } = req.body;
      const gateway = {
        id: gatewayId || `gateway_${Date.now()}`,
        metadata,
        registeredAt: Date.now(),
        lastSeen: Date.now(),
        status: 'online',
        devices: []
      };
      
      this.edgeGateways.set(gateway.id, gateway);
      res.status(201).json(gateway);
    });

    router.put('/gateway/:id/heartbeat', (req, res) => {
      const gateway = this.edgeGateways.get(req.params.id);
      if (!gateway) {
        return res.status(404).json({ error: 'Gateway not found' });
      }
      
      gateway.lastSeen = Date.now();
      gateway.status = 'online';
      
      if (req.body.devices) {
        gateway.devices = req.body.devices;
      }

      const carbonIntensity = this.carbonService.currentIntensity;
      const suggestions = this.behaviorAnalyzer.generatePersonalizedSuggestions().slice(0, 3);

      res.json({
        timestamp: Date.now(),
        carbonIntensity,
        suggestions,
        actions: []
      });
    });

    router.get('/gateways', (req, res) => {
      const gateways = Array.from(this.edgeGateways.values());
      res.json({ gateways, count: gateways.length });
    });

    router.get('/gateway/:id', (req, res) => {
      const gateway = this.edgeGateways.get(req.params.id);
      if (!gateway) {
        return res.status(404).json({ error: 'Gateway not found' });
      }
      res.json(gateway);
    });

    this.app.use('/api/v1', router);
  }

  setupWebSocket() {
    this.wss.on('connection', (ws) => {
      console.log('WebSocket client connected to cloud service');

      ws.on('message', (message) => {
        try {
          const data = JSON.parse(message);
          this.handleWebSocketMessage(ws, data);
        } catch (error) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON' }));
        }
      });

      ws.on('close', () => {
        console.log('WebSocket client disconnected from cloud service');
      });
    });
  }

  handleWebSocketMessage(ws, data) {
    switch (data.type) {
      case 'subscribe':
        this.addSubscription(ws, data.channel);
        ws.send(JSON.stringify({ type: 'subscribed', channel: data.channel }));
        break;
      case 'unsubscribe':
        this.removeSubscription(ws, data.channel);
        ws.send(JSON.stringify({ type: 'unsubscribed', channel: data.channel }));
        break;
      case 'heartbeat':
        if (data.gatewayId) {
          const gateway = this.edgeGateways.get(data.gatewayId);
          if (gateway) {
            gateway.lastSeen = Date.now();
            gateway.status = 'online';
          }
        }
        ws.send(JSON.stringify({ 
          type: 'heartbeat_ack', 
          timestamp: Date.now(),
          carbonIntensity: this.carbonService.currentIntensity
        }));
        break;
      case 'usage_report':
        if (data.records) {
          data.records.forEach(record => {
            this.behaviorAnalyzer.recordDeviceUsage(
              record.deviceId, 
              record.action, 
              record.context
            );
          });
        }
        ws.send(JSON.stringify({ type: 'usage_ack', received: data.records?.length || 0 }));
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

  initializeServices() {
    this.optimizer.initializeDefaultStrategies();
    this.carbonService.startMonitoring(300000);

    this.carbonService.on('intensity:updated', (intensity) => {
      console.log(`Carbon intensity updated: ${intensity.value} gCO2/kWh (${intensity.index})`);
      this.broadcast('carbon', {
        type: 'intensity_update',
        data: intensity
      });
    });

    this.behaviorAnalyzer.on('usage:recorded', (record) => {
      this.broadcast('behavior', {
        type: 'usage_recorded',
        data: record
      });
    });

    this.optimizer.on('optimization:proposed', (optimization) => {
      this.broadcast('optimization', {
        type: 'optimization_proposed',
        data: optimization
      });
    });
  }

  start() {
    this.server.listen(this.port, () => {
      console.log(`Cloud Service running on port ${this.port}`);
      console.log(`API available at http://localhost:${this.port}/api/v1`);
    });
  }
}

const cloudService = new CloudService();
cloudService.start();

module.exports = CloudService;
