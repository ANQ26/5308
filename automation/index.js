require('dotenv').config();
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const SceneOrchestrator = require('./scene-orchestrator');

class AutomationService {
  constructor(deviceManager, localController) {
    this.app = express();
    this.server = http.createServer(this.app);
    this.wss = new WebSocket.Server({ server: this.server });
    this.port = process.env.AUTOMATION_PORT || 8001;

    this.orchestrator = new SceneOrchestrator(deviceManager, localController);
    this.deviceManager = deviceManager;

    this.setupMiddleware();
    this.setupRoutes();
    this.setupWebSocket();
    this.initializeScenes();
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
        activeScene: this.orchestrator.getActiveScene(),
        sceneCount: this.orchestrator.getAllScenes().length,
        timestamp: Date.now()
      });
    });

    router.get('/scenes', (req, res) => {
      const { type, roomId } = req.query;
      let scenes = this.orchestrator.getAllScenes();

      if (type) {
        scenes = scenes.filter(s => s.type === type);
      }
      if (roomId) {
        scenes = scenes.filter(s => s.roomId === roomId);
      }

      res.json({ scenes, count: scenes.length });
    });

    router.get('/scenes/:id', (req, res) => {
      const scene = this.orchestrator.getScene(req.params.id);
      if (!scene) {
        return res.status(404).json({ error: 'Scene not found' });
      }
      res.json(scene);
    });

    router.post('/scenes', (req, res) => {
      try {
        const scene = this.orchestrator.createScene(req.body);
        res.status(201).json(scene);
      } catch (error) {
        res.status(400).json({ error: error.message });
      }
    });

    router.put('/scenes/:id', (req, res) => {
      try {
        const scene = this.orchestrator.updateScene(req.params.id, req.body);
        res.json(scene);
      } catch (error) {
        res.status(404).json({ error: error.message });
      }
    });

    router.delete('/scenes/:id', (req, res) => {
      const success = this.orchestrator.deleteScene(req.params.id);
      if (!success) {
        return res.status(404).json({ error: 'Scene not found' });
      }
      res.json({ success: true });
    });

    router.post('/scenes/:id/execute', async (req, res) => {
      try {
        const result = await this.orchestrator.executeScene(req.params.id, req.body.context);
        res.json(result);
      } catch (error) {
        res.status(400).json({ error: error.message });
      }
    });

    router.get('/scenes/active', (req, res) => {
      const active = this.orchestrator.getActiveScene();
      res.json({ active });
    });

    router.post('/scenes/active/deactivate', (req, res) => {
      this.orchestrator.deactivateScene();
      res.json({ success: true });
    });

    router.get('/scenes/history', (req, res) => {
      const limit = parseInt(req.query.limit) || 20;
      const history = this.orchestrator.getSceneHistory(limit);
      res.json({ history, count: history.length });
    });

    router.get('/schedules', (req, res) => {
      const schedules = this.orchestrator.getScheduledScenes();
      res.json({ schedules, count: schedules.length });
    });

    router.post('/schedules', (req, res) => {
      const { sceneId, schedule } = req.body;
      try {
        const scheduled = this.orchestrator.scheduleScene(sceneId, schedule);
        res.status(201).json(scheduled);
      } catch (error) {
        res.status(400).json({ error: error.message });
      }
    });

    router.delete('/schedules/:id', (req, res) => {
      const success = this.orchestrator.removeScheduledScene(req.params.id);
      if (!success) {
        return res.status(404).json({ error: 'Schedule not found' });
      }
      res.json({ success: true });
    });

    router.post('/scenes/defaults', (req, res) => {
      const scenes = this.orchestrator.createDefaultScenes();
      res.json({ scenes, count: scenes.length, message: 'Default scenes created' });
    });

    router.post('/quick-actions/away', async (req, res) => {
      const scenes = this.orchestrator.getScenesByType('presence');
      const awayScene = scenes.find(s => s.name.includes('离家') || s.name.toLowerCase().includes('away'));
      
      if (awayScene) {
        const result = await this.orchestrator.executeScene(awayScene.id);
        res.json(result);
      } else {
        res.status(404).json({ error: 'Away scene not found' });
      }
    });

    router.post('/quick-actions/home', async (req, res) => {
      const scenes = this.orchestrator.getScenesByType('presence');
      const homeScene = scenes.find(s => s.name.includes('回家') || s.name.toLowerCase().includes('home'));
      
      if (homeScene) {
        const result = await this.orchestrator.executeScene(homeScene.id);
        res.json(result);
      } else {
        res.status(404).json({ error: 'Home scene not found' });
      }
    });

    router.post('/quick-actions/sleep', async (req, res) => {
      const scenes = this.orchestrator.getScenesByType('sleep');
      const sleepScene = scenes.find(s => s.name.includes('睡眠') || s.name.toLowerCase().includes('sleep'));
      
      if (sleepScene) {
        const result = await this.orchestrator.executeScene(sleepScene.id);
        res.json(result);
      } else {
        res.status(404).json({ error: 'Sleep scene not found' });
      }
    });

    router.post('/quick-actions/eco', async (req, res) => {
      const scenes = this.orchestrator.getScenesByType('eco');
      const ecoScene = scenes.find(s => s.name.includes('低碳') || s.name.toLowerCase().includes('eco'));
      
      if (ecoScene) {
        const result = await this.orchestrator.executeScene(ecoScene.id, req.body);
        res.json(result);
      } else {
        res.status(404).json({ error: 'Eco scene not found' });
      }
    });

    this.app.use('/api/v1/automation', router);
  }

  setupWebSocket() {
    this.wss.on('connection', (ws) => {
      console.log('WebSocket client connected to automation service');

      ws.on('message', (message) => {
        try {
          const data = JSON.parse(message);
          this.handleWebSocketMessage(ws, data);
        } catch (error) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON' }));
        }
      });

      ws.on('close', () => {
        console.log('WebSocket client disconnected from automation service');
      });
    });
  }

  async handleWebSocketMessage(ws, data) {
    switch (data.type) {
      case 'execute_scene':
        try {
          const result = await this.orchestrator.executeScene(data.sceneId, data.context);
          ws.send(JSON.stringify({
            type: 'scene_result',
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

  initializeScenes() {
    this.orchestrator.createDefaultScenes();

    this.orchestrator.on('scene:created', (scene) => {
      this.broadcast('scenes', {
        type: 'scene_created',
        data: scene
      });
    });

    this.orchestrator.on('scene:updated', (scene) => {
      this.broadcast('scenes', {
        type: 'scene_updated',
        data: scene
      });
    });

    this.orchestrator.on('scene:deleted', (sceneId) => {
      this.broadcast('scenes', {
        type: 'scene_deleted',
        data: { sceneId }
      });
    });

    this.orchestrator.on('scene:executing', ({ sceneId, scene }) => {
      this.broadcast('scenes', {
        type: 'scene_executing',
        data: { sceneId, scene }
      });
    });

    this.orchestrator.on('scene:executed', ({ sceneId, scene, results }) => {
      this.broadcast('scenes', {
        type: 'scene_executed',
        data: { sceneId, scene, results }
      });
    });

    this.orchestrator.on('scene:failed', ({ sceneId, error }) => {
      this.broadcast('scenes', {
        type: 'scene_failed',
        data: { sceneId, error }
      });
    });
  }

  start() {
    this.server.listen(this.port, () => {
      console.log(`Automation Service running on port ${this.port}`);
      console.log(`API available at http://localhost:${this.port}/api/v1/automation`);
    });
  }
}

module.exports = AutomationService;
