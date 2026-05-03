require('dotenv').config();
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const { Light, AirConditioner, Refrigerator, WashingMachine, WaterHeater } = require('./appliances');
const { 
  TemperatureSensor, 
  HumiditySensor, 
  MotionSensor, 
  LightSensor, 
  PowerSensor, 
  OccupancySensor, 
  CO2Sensor, 
  AirQualitySensor 
} = require('./sensors');

class DeviceSimulator {
  constructor() {
    this.app = express();
    this.server = http.createServer(this.app);
    this.wss = new WebSocket.Server({ server: this.server });
    this.port = process.env.SIMULATOR_PORT || 8002;

    this.devices = new Map();
    this.sensors = new Map();
    this.rooms = new Map();
    this.updateInterval = null;
    this.subscriptions = new Map();

    this.setupMiddleware();
    this.setupRoutes();
    this.setupWebSocket();
    this.initializeSimulation();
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
        deviceCount: this.devices.size,
        sensorCount: this.sensors.size,
        roomCount: this.rooms.size,
        timestamp: Date.now()
      });
    });

    router.get('/devices', (req, res) => {
      const { type, room, status } = req.query;
      let devices = Array.from(this.devices.values());

      if (type) devices = devices.filter(d => d.type === type);
      if (room) devices = devices.filter(d => d.location === room);
      if (status) devices = devices.filter(d => d.status === status);

      res.json({
        devices: devices.map(d => d.getState()),
        count: devices.length
      });
    });

    router.get('/devices/:id', (req, res) => {
      const device = this.devices.get(req.params.id);
      if (!device) {
        return res.status(404).json({ error: 'Device not found' });
      }
      res.json(device.getState());
    });

    router.post('/devices/:id/command', (req, res) => {
      const device = this.devices.get(req.params.id);
      if (!device) {
        return res.status(404).json({ error: 'Device not found' });
      }

      try {
        const result = device.executeCommand(req.body);
        this.broadcast('devices', {
          type: 'device_updated',
          data: result
        });
        res.json(result);
      } catch (error) {
        res.status(400).json({ error: error.message });
      }
    });

    router.get('/sensors', (req, res) => {
      const { type, room } = req.query;
      let sensors = Array.from(this.sensors.values());

      if (type) sensors = sensors.filter(s => s.sensorType === type);
      if (room) sensors = sensors.filter(s => s.location === room);

      res.json({
        sensors: sensors.map(s => s.getState()),
        count: sensors.length
      });
    });

    router.get('/sensors/:id', (req, res) => {
      const sensor = this.sensors.get(req.params.id);
      if (!sensor) {
        return res.status(404).json({ error: 'Sensor not found' });
      }
      res.json({
        ...sensor.getState(),
        history: sensor.getHistory(20),
        trend: sensor.getTrend(5)
      });
    });

    router.post('/sensors/:id/trigger', (req, res) => {
      const sensor = this.sensors.get(req.params.id);
      if (!sensor) {
        return res.status(404).json({ error: 'Sensor not found' });
      }

      const { value } = req.body;
      if (value !== undefined) {
        sensor.setValue(value);
      } else if (sensor.sensorType === 'motion' && sensor.triggerMotion) {
        sensor.triggerMotion();
      }

      res.json(sensor.getState());
    });

    router.get('/rooms', (req, res) => {
      const rooms = Array.from(this.rooms.entries()).map(([id, room]) => ({
        id,
        ...room,
        devices: room.devices.map(d => {
          const device = this.devices.get(d);
          return device ? device.getState() : null;
        }).filter(Boolean),
        sensors: room.sensors.map(s => {
          const sensor = this.sensors.get(s);
          return sensor ? sensor.getState() : null;
        }).filter(Boolean)
      }));
      res.json({ rooms, count: rooms.length });
    });

    router.get('/rooms/:id', (req, res) => {
      const room = this.rooms.get(req.params.id);
      if (!room) {
        return res.status(404).json({ error: 'Room not found' });
      }
      res.json({
        ...room,
        devices: room.devices.map(d => {
          const device = this.devices.get(d);
          return device ? device.getState() : null;
        }).filter(Boolean),
        sensors: room.sensors.map(s => {
          const sensor = this.sensors.get(s);
          return sensor ? sensor.getState() : null;
        }).filter(Boolean)
      });
    });

    router.get('/summary', (req, res) => {
      const devices = Array.from(this.devices.values());
      const sensors = Array.from(this.sensors.values());
      
      const totalPower = devices.reduce((sum, d) => sum + d.powerConsumption, 0);
      const activeDevices = devices.filter(d => d.status === 'on').length;
      const energyToday = devices.reduce((sum, d) => sum + d.energyConsumed, 0);

      res.json({
        summary: {
          totalDevices: this.devices.size,
          activeDevices,
          totalPower,
          energyToday,
          estimatedCO2: energyToday * 400 / 1000,
          sensorCount: this.sensors.size,
          roomCount: this.rooms.size
        },
        devices: {
          byType: devices.reduce((acc, d) => {
            acc[d.type] = (acc[d.type] || 0) + 1;
            return acc;
          }, {}),
          byStatus: devices.reduce((acc, d) => {
            acc[d.status] = (acc[d.status] || 0) + 1;
            return acc;
          }, {})
        },
        timestamp: Date.now()
      });
    });

    router.post('/reset', (req, res) => {
      this.devices.forEach(device => {
        if (device.type !== 'refrigerator') {
          device.turnOff();
        }
        device.energyConsumed = 0;
        device.operationTime = 0;
      });

      res.json({
        success: true,
        message: 'All devices reset to initial state'
      });
    });

    this.app.use('/api/v1/simulator', router);
  }

  setupWebSocket() {
    this.wss.on('connection', (ws) => {
      console.log('WebSocket client connected to device simulator');

      ws.on('message', (message) => {
        try {
          const data = JSON.parse(message);
          this.handleWebSocketMessage(ws, data);
        } catch (error) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON' }));
        }
      });

      ws.on('close', () => {
        console.log('WebSocket client disconnected from device simulator');
        this.cleanupSubscriptions(ws);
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

      case 'device_command':
        this.handleDeviceCommand(ws, data);
        break;

      case 'sensor_trigger':
        this.handleSensorTrigger(ws, data);
        break;

      case 'request_state':
        this.sendStateSnapshot(ws);
        break;

      default:
        ws.send(JSON.stringify({ type: 'error', message: 'Unknown message type' }));
    }
  }

  handleDeviceCommand(ws, data) {
    const device = this.devices.get(data.deviceId);
    if (!device) {
      ws.send(JSON.stringify({
        type: 'error',
        requestId: data.requestId,
        message: 'Device not found'
      }));
      return;
    }

    try {
      const result = device.executeCommand(data.command);
      ws.send(JSON.stringify({
        type: 'command_result',
        requestId: data.requestId,
        deviceId: data.deviceId,
        result
      }));
      this.broadcast('devices', {
        type: 'device_updated',
        data: result
      });
    } catch (error) {
      ws.send(JSON.stringify({
        type: 'error',
        requestId: data.requestId,
        message: error.message
      }));
    }
  }

  handleSensorTrigger(ws, data) {
    const sensor = this.sensors.get(data.sensorId);
    if (!sensor) {
      ws.send(JSON.stringify({
        type: 'error',
        requestId: data.requestId,
        message: 'Sensor not found'
      }));
      return;
    }

    if (data.value !== undefined) {
      sensor.setValue(data.value);
    } else if (sensor.sensorType === 'motion' && sensor.triggerMotion) {
      sensor.triggerMotion();
    }

    const state = sensor.getState();
    ws.send(JSON.stringify({
      type: 'sensor_updated',
      requestId: data.requestId,
      sensorId: data.sensorId,
      data: state
    }));
    this.broadcast('sensors', {
      type: 'sensor_reading',
      data: state
    });
  }

  sendStateSnapshot(ws) {
    const snapshot = {
      type: 'state_snapshot',
      devices: Array.from(this.devices.values()).map(d => d.getState()),
      sensors: Array.from(this.sensors.values()).map(s => s.getState()),
      rooms: Array.from(this.rooms.keys()),
      timestamp: Date.now()
    };
    ws.send(JSON.stringify(snapshot));
  }

  addSubscription(ws, channel) {
    if (!this.subscriptions.has(channel)) {
      this.subscriptions.set(channel, new Set());
    }
    this.subscriptions.get(channel).add(ws);
  }

  removeSubscription(ws, channel) {
    if (this.subscriptions.has(channel)) {
      this.subscriptions.get(channel).delete(ws);
    }
  }

  cleanupSubscriptions(ws) {
    this.subscriptions.forEach((subscribers) => {
      subscribers.delete(ws);
    });
  }

  broadcast(channel, message) {
    if (!this.subscriptions.has(channel)) return;

    const subscribers = this.subscriptions.get(channel);
    subscribers.forEach(ws => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(message));
      }
    });
  }

  initializeSimulation() {
    this.createRooms();
    this.createDevices();
    this.createSensors();
    this.setupDeviceListeners();
    this.setupSensorListeners();
    this.startSimulationLoop();

    console.log('Device simulation initialized');
    console.log(`Created ${this.devices.size} devices and ${this.sensors.size} sensors`);
  }

  createRooms() {
    const roomDefinitions = [
      { id: 'living_room', name: '客厅', floor: 1 },
      { id: 'bedroom', name: '卧室', floor: 1 },
      { id: 'kitchen', name: '厨房', floor: 1 },
      { id: 'bathroom', name: '浴室', floor: 1 },
      { id: 'study', name: '书房', floor: 2 }
    ];

    roomDefinitions.forEach(room => {
      this.rooms.set(room.id, {
        ...room,
        devices: [],
        sensors: []
      });
    });
  }

  createDevices() {
    const deviceDefinitions = [
      {
        id: 'light_living_1',
        name: '客厅主灯',
        type: 'light',
        location: 'living_room',
        powerRating: 60,
        initialState: { brightness: 100, colorTemp: 4000 }
      },
      {
        id: 'light_living_2',
        name: '客厅台灯',
        type: 'light',
        location: 'living_room',
        powerRating: 15,
        initialState: { brightness: 70, colorTemp: 3000 }
      },
      {
        id: 'light_bedroom_1',
        name: '卧室灯',
        type: 'light',
        location: 'bedroom',
        powerRating: 40,
        initialState: { brightness: 100, colorTemp: 3500 }
      },
      {
        id: 'light_kitchen_1',
        name: '厨房灯',
        type: 'light',
        location: 'kitchen',
        powerRating: 80,
        initialState: { brightness: 100, colorTemp: 5000 }
      },
      {
        id: 'light_bathroom_1',
        name: '浴室灯',
        type: 'light',
        location: 'bathroom',
        powerRating: 30,
        initialState: { brightness: 100, colorTemp: 4000 }
      },
      {
        id: 'light_study_1',
        name: '书房灯',
        type: 'light',
        location: 'study',
        powerRating: 50,
        initialState: { brightness: 100, colorTemp: 4500 }
      },
      {
        id: 'ac_living',
        name: '客厅空调',
        type: 'air_conditioner',
        location: 'living_room',
        powerRating: 1500,
        initialState: { mode: 'cool', targetTemp: 24, currentTemp: 26, ecoMode: false }
      },
      {
        id: 'ac_bedroom',
        name: '卧室空调',
        type: 'air_conditioner',
        location: 'bedroom',
        powerRating: 1200,
        initialState: { mode: 'cool', targetTemp: 25, currentTemp: 26, ecoMode: false }
      },
      {
        id: 'ac_study',
        name: '书房空调',
        type: 'air_conditioner',
        location: 'study',
        powerRating: 1000,
        initialState: { mode: 'cool', targetTemp: 24, currentTemp: 25, ecoMode: true }
      },
      {
        id: 'refrigerator_main',
        name: '冰箱',
        type: 'refrigerator',
        location: 'kitchen',
        powerRating: 150,
        initialState: { fridgeTemp: 4, freezerTemp: -18, ecoMode: true }
      },
      {
        id: 'washing_machine',
        name: '洗衣机',
        type: 'washing_machine',
        location: 'bathroom',
        powerRating: 500,
        initialState: { program: 'cotton', temperature: 40, spinSpeed: 1200, ecoMode: true }
      },
      {
        id: 'water_heater',
        name: '热水器',
        type: 'water_heater',
        location: 'bathroom',
        powerRating: 2000,
        initialState: { targetTemp: 50, currentTemp: 45, ecoMode: true }
      }
    ];

    deviceDefinitions.forEach(def => {
      let device;
      switch (def.type) {
        case 'light':
          device = new Light(def);
          break;
        case 'air_conditioner':
          device = new AirConditioner(def);
          break;
        case 'refrigerator':
          device = new Refrigerator(def);
          device.turnOn();
          break;
        case 'washing_machine':
          device = new WashingMachine(def);
          break;
        case 'water_heater':
          device = new WaterHeater(def);
          break;
        default:
          return;
      }

      this.devices.set(device.id, device);
      
      const room = this.rooms.get(device.location);
      if (room) {
        room.devices.push(device.id);
      }
    });
  }

  createSensors() {
    const sensorDefinitions = [
      {
        id: 'temp_living',
        name: '客厅温度',
        sensorType: 'temperature',
        location: 'living_room',
        interval: 5000,
        initialValue: 24,
        minValue: 15,
        maxValue: 35
      },
      {
        id: 'temp_bedroom',
        name: '卧室温度',
        sensorType: 'temperature',
        location: 'bedroom',
        interval: 5000,
        initialValue: 25,
        minValue: 15,
        maxValue: 35
      },
      {
        id: 'temp_kitchen',
        name: '厨房温度',
        sensorType: 'temperature',
        location: 'kitchen',
        interval: 5000,
        initialValue: 26,
        minValue: 15,
        maxValue: 35
      },
      {
        id: 'temp_study',
        name: '书房温度',
        sensorType: 'temperature',
        location: 'study',
        interval: 5000,
        initialValue: 24,
        minValue: 15,
        maxValue: 35
      },
      {
        id: 'humidity_living',
        name: '客厅湿度',
        sensorType: 'humidity',
        location: 'living_room',
        interval: 5000,
        initialValue: 55,
        minValue: 20,
        maxValue: 80
      },
      {
        id: 'humidity_bedroom',
        name: '卧室湿度',
        sensorType: 'humidity',
        location: 'bedroom',
        interval: 5000,
        initialValue: 50,
        minValue: 20,
        maxValue: 80
      },
      {
        id: 'humidity_kitchen',
        name: '厨房湿度',
        sensorType: 'humidity',
        location: 'kitchen',
        interval: 5000,
        initialValue: 60,
        minValue: 20,
        maxValue: 80
      },
      {
        id: 'humidity_bathroom',
        name: '浴室湿度',
        sensorType: 'humidity',
        location: 'bathroom',
        interval: 5000,
        initialValue: 70,
        minValue: 20,
        maxValue: 90
      },
      {
        id: 'motion_living',
        name: '客厅人体感应',
        sensorType: 'motion',
        location: 'living_room',
        interval: 2000,
        sensitivity: 0.3,
        motionTimeout: 10000
      },
      {
        id: 'motion_bedroom',
        name: '卧室人体感应',
        sensorType: 'motion',
        location: 'bedroom',
        interval: 2000,
        sensitivity: 0.2,
        motionTimeout: 15000
      },
      {
        id: 'motion_kitchen',
        name: '厨房人体感应',
        sensorType: 'motion',
        location: 'kitchen',
        interval: 2000,
        sensitivity: 0.4,
        motionTimeout: 8000
      },
      {
        id: 'motion_study',
        name: '书房人体感应',
        sensorType: 'motion',
        location: 'study',
        interval: 2000,
        sensitivity: 0.25,
        motionTimeout: 12000
      },
      {
        id: 'light_living',
        name: '客厅光照',
        sensorType: 'light',
        location: 'living_room',
        interval: 3000,
        initialValue: 500,
        minValue: 0,
        maxValue: 10000
      },
      {
        id: 'light_bedroom',
        name: '卧室光照',
        sensorType: 'light',
        location: 'bedroom',
        interval: 3000,
        initialValue: 200,
        minValue: 0,
        maxValue: 10000
      },
      {
        id: 'light_kitchen',
        name: '厨房光照',
        sensorType: 'light',
        location: 'kitchen',
        interval: 3000,
        initialValue: 800,
        minValue: 0,
        maxValue: 10000
      },
      {
        id: 'light_study',
        name: '书房光照',
        sensorType: 'light',
        location: 'study',
        interval: 3000,
        initialValue: 600,
        minValue: 0,
        maxValue: 10000
      },
      {
        id: 'occupancy_living',
        name: '客厅占用',
        sensorType: 'occupancy',
        location: 'living_room',
        interval: 5000,
        occupancyTimeout: 30000
      },
      {
        id: 'occupancy_bedroom',
        name: '卧室占用',
        sensorType: 'occupancy',
        location: 'bedroom',
        interval: 5000,
        occupancyTimeout: 60000
      },
      {
        id: 'occupancy_kitchen',
        name: '厨房占用',
        sensorType: 'occupancy',
        location: 'kitchen',
        interval: 5000,
        occupancyTimeout: 20000
      },
      {
        id: 'occupancy_study',
        name: '书房占用',
        sensorType: 'occupancy',
        location: 'study',
        interval: 5000,
        occupancyTimeout: 45000
      },
      {
        id: 'co2_living',
        name: '客厅CO2',
        sensorType: 'co2',
        location: 'living_room',
        interval: 10000,
        initialValue: 450,
        minValue: 400,
        maxValue: 2000
      },
      {
        id: 'co2_bedroom',
        name: '卧室CO2',
        sensorType: 'co2',
        location: 'bedroom',
        interval: 10000,
        initialValue: 430,
        minValue: 400,
        maxValue: 2000
      },
      {
        id: 'co2_study',
        name: '书房CO2',
        sensorType: 'co2',
        location: 'study',
        interval: 10000,
        initialValue: 440,
        minValue: 400,
        maxValue: 2000
      },
      {
        id: 'aqi_living',
        name: '客厅空气质量',
        sensorType: 'air_quality',
        location: 'living_room',
        interval: 10000,
        initialValue: 35,
        minValue: 0,
        maxValue: 500
      },
      {
        id: 'aqi_kitchen',
        name: '厨房空气质量',
        sensorType: 'air_quality',
        location: 'kitchen',
        interval: 10000,
        initialValue: 60,
        minValue: 0,
        maxValue: 500
      },
      {
        id: 'aqi_study',
        name: '书房空气质量',
        sensorType: 'air_quality',
        location: 'study',
        interval: 10000,
        initialValue: 40,
        minValue: 0,
        maxValue: 500
      },
      {
        id: 'power_main',
        name: '总功率',
        sensorType: 'power',
        location: 'living_room',
        interval: 2000,
        initialValue: 0,
        minValue: 0,
        maxValue: 10000
      }
    ];

    sensorDefinitions.forEach(def => {
      let sensor;
      switch (def.sensorType) {
        case 'temperature':
          sensor = new TemperatureSensor(def);
          break;
        case 'humidity':
          sensor = new HumiditySensor(def);
          break;
        case 'motion':
          sensor = new MotionSensor(def);
          break;
        case 'light':
          sensor = new LightSensor(def);
          break;
        case 'power':
          sensor = new PowerSensor(def);
          break;
        case 'occupancy':
          sensor = new OccupancySensor(def);
          break;
        case 'co2':
          sensor = new CO2Sensor(def);
          break;
        case 'air_quality':
          sensor = new AirQualitySensor(def);
          break;
        default:
          return;
      }

      this.sensors.set(sensor.id, sensor);
      
      const room = this.rooms.get(sensor.location);
      if (room) {
        room.sensors.push(sensor.id);
      }

      sensor.start();
    });
  }

  setupDeviceListeners() {
    this.devices.forEach((device, id) => {
      device.on('state:changed', (data) => {
        this.broadcast('devices', {
          type: 'device_updated',
          data: { id, ...data }
        });
      });
    });
  }

  setupSensorListeners() {
    this.sensors.forEach((sensor, id) => {
      sensor.on('reading', (data) => {
        this.broadcast('sensors', {
          type: 'sensor_reading',
          data
        });
      });

      if (sensor.on) {
        sensor.on('motion_detected', (data) => {
          this.broadcast('sensors', {
            type: 'motion_detected',
            data
          });
        });

        sensor.on('occupancy_change', (data) => {
          this.broadcast('sensors', {
            type: 'occupancy_changed',
            data
          });
        });
      }
    });
  }

  startSimulationLoop() {
    const tickInterval = 1000;
    
    this.updateInterval = setInterval(() => {
      this.tick();
    }, tickInterval);
  }

  tick() {
    this.devices.forEach(device => {
      device.tick();
    });

    const totalPower = Array.from(this.devices.values())
      .reduce((sum, d) => sum + d.powerConsumption, 0);

    const powerSensor = this.sensors.get('power_main');
    if (powerSensor) {
      powerSensor.setDeviceStatus(totalPower > 0 ? 'on' : 'off', totalPower);
    }
  }

  start() {
    this.server.listen(this.port, () => {
      console.log(`Device Simulator running on port ${this.port}`);
      console.log(`API available at http://localhost:${this.port}/api/v1/simulator`);
    });
  }

  stop() {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
    }
    
    this.sensors.forEach(sensor => {
      sensor.stop();
    });

    this.server.close();
    console.log('Device Simulator stopped');
  }
}

const simulator = new DeviceSimulator();
simulator.start();

module.exports = DeviceSimulator;
