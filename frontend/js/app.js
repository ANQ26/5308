class App {
  constructor() {
    this.initialized = false;
  }

  async init() {
    if (this.initialized) return;

    console.log('🚀 Initializing Smart Home Carbon Optimizer...');

    chartManager.init();

    uiManager.init();

    setupChatInput();
    setupVoiceInput();
    uiManager.setupQuickActions();

    try {
      await initWebSocketConnections();
    } catch (error) {
      console.warn('WebSocket connection failed, will use polling:', error);
    }

    await uiManager.loadPageData('dashboard');

    this.setupDataStreamListeners();

    this.initialized = true;
    console.log('✅ Smart Home Carbon Optimizer initialized successfully!');
  }

  setupDataStreamListeners() {
    dataStream.subscribe('sensors:update', (data) => {
      this.handleSensorUpdate(data);
    });

    dataStream.subscribe('devices:update', (data) => {
      this.handleDeviceUpdate(data);
    });

    dataStream.subscribe('motion:detected', (data) => {
      this.handleMotionDetected(data);
    });

    dataStream.subscribe('system:connection', (data) => {
      console.log('Connection status:', data);
    });
  }

  handleSensorUpdate(data) {
    if (data.sensorType === 'power') {
      chartManager.updatePowerChart(data.value);
    }
  }

  handleDeviceUpdate(data) {
    if (uiManager.currentPage === 'dashboard' || uiManager.currentPage === 'devices') {
      loadDevices();
    }
  }

  handleMotionDetected(data) {
    console.log('Motion detected:', data);
  }

  destroy() {
    uiManager.stopDataPolling();
    wsManager.disconnect('simulator');
    wsManager.disconnect('nlp');
    chartManager.destroy();
    this.initialized = false;
  }
}

const app = new App();

document.addEventListener('DOMContentLoaded', async () => {
  await app.init();
});

window.addEventListener('beforeunload', () => {
  app.destroy();
});
