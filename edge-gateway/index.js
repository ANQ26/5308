require('dotenv').config();
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const DeviceManager = require('./device-manager');
const DataCollector = require('./data-collector');
const LocalController = require('./local-controller');

class EdgeGateway {
  constructor() {
    this.app = express();
    this.server = http.createServer(this.app);
    this.wss = new WebSocket.Server({ server: this.server });
    this.port = process.env.EDGE_PORT || 8000;

    this.deviceManager = new DeviceManager();
    this.dataCollector = new DataCollector(this.deviceManager);
    this.localController = new LocalController(this.deviceManager, this.dataCollector);

    this.initializeDevices();
    this.setupMiddleware();
    this.setupRoutes();
    this.setupWebSocket();
    this.setupEventListeners();
  }

  initializeDevices() {
    const defaultDevices = [
      { name: 'Living Room Light', type: 'light', location: 'living_room', powerRating: 60, status: 'off' },
      { name: 'Living Room AC', type: 'air_conditioner', location: 'living_room', powerRating: 2000, status: 'off', currentTemp: 24 },
      { name: 'Bedroom Light', type: 'light', location: 'bedroom', powerRating: 40, status: 'off' },
      { name: 'Bedroom AC', type: 'air_conditioner', location: 'bedroom', powerRating: 1500, status: 'off', currentTemp: 22 },
      { name: 'Kitchen Light', type: 'light', location: 'kitchen', powerRating: 80, status: 'off' },
      { name: 'Refrigerator', type: 'refrigerator', location: 'kitchen', powerRating: 150, status: 'on' },
      { name: 'Washing Machine', type: 'washing_machine', location: 'utility', powerRating: 500, status: 'off' },
      { name: 'Water Heater', type: 'water_heater', location: 'bathroom', powerRating: 3000, status: 'off' },
      { name: 'Living Room Temp', type: 'sensor', location: 'living_room', sensorType: 'temperature' },
      { name: 'Living Room Humidity', type: 'sensor', location: 'living_room', sensorType: 'humidity' },
      { name: 'Living Room Motion', type: 'sensor', location: 'living_room', sensorType: 'motion' },
      { name: 'Bedroom Temp', type: 'sensor', location: 'bedroom', sensorType: 'temperature' },
      { name: 'Bedroom Motion', type: 'sensor', location: 'bedroom', sensorType: 'motion' },
      { name: 'Kitchen Temp', type: 'sensor', location: 'kitchen', sensorType: 'temperature' }
    ];

    defaultDevices.forEach(device => {
      this.deviceManager.registerDevice(device);
    });

    console.log(`Initialized ${defaultDevices.length} default devices`);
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
      res.json({ status: 'healthy', timestamp: Date.now() });
    });

    router.get('/devices', (req, res) => {
      const devices = this.deviceManager.getAllDevices();
      res.json({ devices, count: devices.length });
    });

    router.get('/devices/:id', (req, res) => {
      const device = this.deviceManager.getDevice(req.params.id);
      if (!device) {
        return res.status(404).json({ error: 'Device not found' });
      }
      res.json(device);
    });

    router.post('/devices/:id/control', (req, res) => {
      try {
        const result = this.deviceManager.controlDevice(req.params.id, req.body);
        res.json(result);
      } catch (error) {
        res.status(400).json({ error: error.message });
      }
    });

    router.get('/sensors', (req, res) => {
      const sensors = this.deviceManager.getDevicesByType('sensor');
      const sensorData = sensors.map(sensor => ({
        ...sensor,
        latestReading: this.dataCollector.getLatestSensorReading(sensor.id)
      }));
      res.json({ sensors: sensorData });
    });

    router.get('/sensors/:id/history', (req, res) => {
      const history = this.dataCollector.getSensorHistory(req.params.id, req.query.limit);
      res.json({ sensorId: req.params.id, history });
    });

    router.get('/power/consumption', (req, res) => {
      const total = this.deviceManager.getTotalPowerConsumption();
      const devices = this.deviceManager.getAllDevices().map(d => ({
        id: d.id,
        name: d.name,
        type: d.type,
        power: d.status === 'on' ? d.powerConsumption : 0,
        status: d.status
      }));

      res.json({
        totalPower: total,
        unit: 'W',
        devices,
        timestamp: Date.now()
      });
    });

    router.get('/rules', (req, res) => {
      res.json({ rules: this.localController.automationRules });
    });

    router.post('/rules', (req, res) => {
      const rule = this.localController.addAutomationRule(req.body);
      res.status(201).json(rule);
    });

    router.delete('/rules/:id', (req, res) => {
      const removed = this.localController.removeAutomationRule(req.params.id);
      if (!removed) {
        return res.status(404).json({ error: 'Rule not found' });
      }
      res.json(removed);
    });

    router.put('/rules/:id/toggle', (req, res) => {
      const rule = this.localController.toggleRule(req.params.id, req.body.enabled);
      if (!rule) {
        return res.status(404).json({ error: 'Rule not found' });
      }
      res.json(rule);
    });

    router.get('/room/:roomId/status', (req, res) => {
      const roomId = req.params.roomId;
      const temp = this.dataCollector.getRoomTemperature(roomId);
      const occupancy = this.dataCollector.getRoomOccupancy(roomId);
      
      const devices = this.deviceManager.getAllDevices().filter(d => d.location === roomId);

      res.json({
        roomId,
        temperature: temp,
        occupancy,
        devices,
        timestamp: Date.now()
      });
    });

    this.app.use('/api/v1', router);
  }

  setupWebSocket() {
    this.wss.on('connection', (ws) => {
      console.log('WebSocket client connected');

      ws.on('message', (message) => {
        try {
          const data = JSON.parse(message);
          this.handleWebSocketMessage(ws, data);
        } catch (error) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON' }));
        }
      });

      ws.on('close', () => {
        console.log('WebSocket client disconnected');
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
      case 'control':
        try {
          const result = this.deviceManager.controlDevice(data.deviceId, data.command);
          ws.send(JSON.stringify({ type: 'control_result', result }));
        } catch (error) {
          ws.send(JSON.stringify({ type: 'error', message: error.message }));
        }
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

  setupEventListeners() {
    this.deviceManager.on('device:updated', (device) => {
      this.broadcast('devices', { type: 'device_updated', device, timestamp: Date.now() });
    });

    this.dataCollector.on('sensor:data', (data) => {
      this.broadcast('sensors', { type: 'sensor_data', ...data });
    });

    this.localController.on('rule:executed', (data) => {
      this.broadcast('automation', { type: 'rule_executed', ...data });
    });
  }

  setCarbonIntensity(intensity) {
    this.localController.setCarbonIntensity(intensity);
  }

  start() {
    this.dataCollector.startCollection(5000);
    
    setInterval(() => {
      this.localController.evaluateAllRules();
    }, 10000);

    this.server.listen(this.port, () => {
      console.log(`Edge Gateway running on port ${this.port}`);
      console.log(`API available at http://localhost:${this.port}/api/v1`);
    });
  }
}

const edgeGateway = new EdgeGateway();
edgeGateway.start();

module.exports = EdgeGateway;
