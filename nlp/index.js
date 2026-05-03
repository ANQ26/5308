require('dotenv').config();
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const EventEmitter = require('events');

const IntentRecognizer = require('./intent-recognizer');
const EntityExtractor = require('./entity-extractor');
const DialogManager = require('./dialog-manager');

class NLPService extends EventEmitter {
  constructor(options = {}) {
    super();
    
    this.app = express();
    this.server = http.createServer(this.app);
    this.wss = new WebSocket.Server({ server: this.server });
    this.port = process.env.NLP_PORT || 8003;

    this.intentRecognizer = new IntentRecognizer(options);
    this.entityExtractor = new EntityExtractor(options);
    this.dialogManager = new DialogManager(options);

    this.subscriptions = new Map();
    this.edgeAIClient = options.edgeAIClient || null;

    this.setupMiddleware();
    this.setupRoutes();
    this.setupWebSocket();
    this.setupEventListeners();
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
        stats: {
          conversations: this.dialogManager.getStatistics(),
          supportedIntents: this.intentRecognizer.getSupportedIntents().length
        }
      });
    });

    router.post('/parse', async (req, res) => {
      try {
        const { command, context = {}, conversationId } = req.body;
        
        if (!command) {
          return res.status(400).json({ error: 'Command is required' });
        }

        const result = await this.parseCommand(command, { context, conversationId });
        res.json(result);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    router.post('/conversation/start', (req, res) => {
      const { userId } = req.body;
      const conversationId = this.dialogManager.startConversation(userId);
      res.json({ conversationId, userId });
    });

    router.post('/conversation/:id/message', async (req, res) => {
      try {
        const { id } = req.params;
        const { message } = req.body;
        
        if (!message) {
          return res.status(400).json({ error: 'Message is required' });
        }

        const result = await this.processConversationMessage(id, message);
        res.json(result);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    router.get('/conversation/:id/history', (req, res) => {
      const { id } = req.params;
      const { limit = 20 } = req.query;
      
      const history = this.dialogManager.getConversationHistory(id, parseInt(limit));
      res.json({ history, count: history.length });
    });

    router.post('/conversation/:id/confirm', (req, res) => {
      const { id } = req.params;
      const { confirmed } = req.body;
      
      const result = this.dialogManager.confirmAction(id, confirmed);
      res.json(result);
    });

    router.post('/conversation/:id/end', (req, res) => {
      const { id } = req.params;
      const success = this.dialogManager.endConversation(id);
      res.json({ success });
    });

    router.get('/intents', (req, res) => {
      const intents = this.intentRecognizer.getSupportedIntents();
      res.json({ intents, count: intents.length });
    });

    router.post('/intent/recognize', async (req, res) => {
      const { command, context } = req.body;
      const result = await this.intentRecognizer.recognize(command, context);
      res.json(result);
    });

    router.post('/entities/extract', async (req, res) => {
      const { command, context } = req.body;
      const entities = await this.entityExtractor.extract(command, context);
      const grouped = this.entityExtractor.groupByType(entities);
      res.json({ entities, grouped });
    });

    router.get('/stats', (req, res) => {
      res.json({
        dialogManager: this.dialogManager.getStatistics(),
        intentRecognizer: {
          supportedIntents: this.intentRecognizer.getSupportedIntents()
        }
      });
    });

    this.app.use('/api/v1/nlp', router);
  }

  setupWebSocket() {
    this.wss.on('connection', (ws) => {
      console.log('WebSocket client connected to NLP service');

      ws.on('message', (message) => {
        try {
          const data = JSON.parse(message);
          this.handleWebSocketMessage(ws, data);
        } catch (error) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON' }));
        }
      });

      ws.on('close', () => {
        console.log('WebSocket client disconnected from NLP service');
        this.cleanupSubscriptions(ws);
      });
    });
  }

  async handleWebSocketMessage(ws, data) {
    switch (data.type) {
      case 'parse':
        try {
          const result = await this.parseCommand(data.command, {
            context: data.context,
            conversationId: data.conversationId
          });
          ws.send(JSON.stringify({
            type: 'parse_result',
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

      case 'conversation_message':
        try {
          const result = await this.processConversationMessage(
            data.conversationId,
            data.message
          );
          ws.send(JSON.stringify({
            type: 'conversation_result',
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

  setupEventListeners() {
    this.dialogManager.on('conversation:started', (data) => {
      this.broadcast('conversations', {
        type: 'conversation_started',
        data
      });
    });

    this.dialogManager.on('conversation:ended', (data) => {
      this.broadcast('conversations', {
        type: 'conversation_ended',
        data
      });
    });

    this.dialogManager.on('message:received', (data) => {
      this.broadcast('messages', {
        type: 'message_received',
        data
      });
    });

    this.dialogManager.on('message:sent', (data) => {
      this.broadcast('messages', {
        type: 'message_sent',
        data
      });
    });

    this.dialogManager.on('action:confirmed', (data) => {
      this.broadcast('actions', {
        type: 'action_confirmed',
        data
      });
    });
  }

  async parseCommand(command, options = {}) {
    const { context = {}, conversationId } = options;

    let dialogContext = context;
    if (conversationId) {
      const conversation = this.dialogManager.getConversation(conversationId);
      if (conversation) {
        dialogContext = this.dialogManager.buildContext(conversation);
      }
    }

    const intentResult = await this.intentRecognizer.recognize(command, dialogContext);
    const entities = await this.entityExtractor.extract(command, dialogContext);

    const result = {
      originalCommand: command,
      intent: intentResult.intent,
      intentCategory: intentResult.category,
      confidence: intentResult.confidence,
      alternatives: intentResult.alternatives,
      entities,
      groupedEntities: this.entityExtractor.groupByType(entities),
      timestamp: Date.now()
    };

    if (this.edgeAIClient) {
      try {
        const enhancedResult = await this.enhanceWithAI(command, result, dialogContext);
        Object.assign(result, enhancedResult);
      } catch (error) {
        console.log('AI enhancement failed, using local result:', error.message);
      }
    }

    result.interpretation = this.generateInterpretation(result);
    result.actions = this.generateActions(result);
    result.followUpQuestions = this.dialogManager.generateFollowUpQuestions(
      result.intent,
      result.entities,
      dialogContext
    );

    this.emit('command:parsed', result);

    return result;
  }

  async enhanceWithAI(command, localResult, context) {
    if (!this.edgeAIClient) return {};

    try {
      const aiResult = await this.edgeAIClient.inferNaturalLanguageCommand(command, context);
      
      if (aiResult.confidence > localResult.confidence + 0.2) {
        return {
          enhanced: true,
          enhancedBy: 'edge_ai',
          intent: aiResult.intent,
          actions: aiResult.actions,
          interpretation: aiResult.interpretation
        };
      }
    } catch (error) {
      console.log('Edge AI enhancement failed:', error.message);
    }

    return { enhanced: false };
  }

  generateInterpretation(result) {
    const { intent, entities, groupedEntities } = result;
    const devices = groupedEntities.device?.map(e => e.value) || [];
    const rooms = groupedEntities.room?.map(e => e.value) || [];
    const parameters = groupedEntities.parameter?.map(e => e.value) || [];
    const numbers = groupedEntities.number?.map(e => e.value) || [];

    const interpretations = {
      'TURN_ON': this.interpretTurnOn(devices, rooms),
      'TURN_OFF': this.interpretTurnOff(devices, rooms),
      'TOGGLE': this.interpretToggle(devices, rooms),
      'INCREASE': this.interpretAdjust(parameters, numbers, '增加'),
      'DECREASE': this.interpretAdjust(parameters, numbers, '减少'),
      'SET_VALUE': this.interpretSetValue(parameters, numbers, devices),
      'ENABLE_ECO': '已识别为启用节能模式',
      'SET_MODE': this.interpretSetMode(entities, devices),
      'SCENE_HOME': '已识别为激活回家模式',
      'SCENE_AWAY': '已识别为激活离家模式',
      'SCENE_SLEEP': '已识别为激活睡眠模式',
      'SCENE_MOVIE': '已识别为激活影院模式',
      'SCENE_READING': '已识别为激活阅读模式',
      'SCENE_PARTY': '已识别为激活派对模式',
      'QUERY_STATUS': this.interpretQuery('状态', devices, rooms),
      'QUERY_ENERGY': this.interpretQuery('能耗', devices, rooms),
      'QUERY_CARBON': this.interpretQuery('碳足迹', devices, rooms),
      'QUERY_REPORT': this.interpretQuery('报告', devices, rooms),
      'QUERY_SUGGESTIONS': this.interpretQuery('建议', devices, rooms),
      'SCHEDULE_DEVICE': this.interpretSchedule(devices, entities),
      'DELAY_START': this.interpretDelay(devices, entities),
      'SMART_SCHEDULE': this.interpretSmartSchedule(devices),
      'GREETING': '您好！有什么可以帮您的？',
      'THANKS': '不客气！很高兴为您服务。',
      'HELP': this.generateHelpText(),
      'CONFIRM': '已确认',
      'DENY': '已取消',
      'UNKNOWN': '抱歉，我不太理解您的指令，请尝试重新表述。'
    };

    return interpretations[intent] || `已识别意图: ${intent}`;
  }

  interpretTurnOn(devices, rooms) {
    if (devices.length === 0 && rooms.length === 0) {
      return '您想打开哪个设备？';
    }
    const deviceStr = devices.length > 0 ? devices.join('、') : '设备';
    const roomStr = rooms.length > 0 ? `${rooms.join('、')}的` : '';
    return `正在打开${roomStr}${deviceStr}`;
  }

  interpretTurnOff(devices, rooms) {
    if (devices.length === 0 && rooms.length === 0) {
      return '您想关闭哪个设备？';
    }
    const deviceStr = devices.length > 0 ? devices.join('、') : '设备';
    const roomStr = rooms.length > 0 ? `${rooms.join('、')}的` : '';
    return `正在关闭${roomStr}${deviceStr}`;
  }

  interpretToggle(devices, rooms) {
    const deviceStr = devices.length > 0 ? devices.join('、') : '设备';
    const roomStr = rooms.length > 0 ? `${rooms.join('、')}的` : '';
    return `正在切换${roomStr}${deviceStr}的状态`;
  }

  interpretAdjust(parameters, numbers, direction) {
    const paramStr = parameters.length > 0 ? parameters.join('、') : '参数';
    const valueStr = numbers.length > 0 ? ` ${numbers[0]}` : '';
    return `正在${direction}${paramStr}${valueStr}`;
  }

  interpretSetValue(parameters, numbers, devices) {
    const paramStr = parameters.length > 0 ? parameters.join('、') : '参数';
    const valueStr = numbers.length > 0 ? `为 ${numbers[0]}` : '';
    const deviceStr = devices.length > 0 ? `${devices[0]}的` : '';
    return `正在设置${deviceStr}${paramStr}${valueStr}`;
  }

  interpretSetMode(entities, devices) {
    const modes = entities.filter(e => e.type === 'mode').map(e => e.value);
    const modeStr = modes.length > 0 ? modes.join('、') : '模式';
    const deviceStr = devices.length > 0 ? `${devices[0]}的` : '';
    return `正在设置${deviceStr}${modeStr}模式`;
  }

  interpretQuery(queryType, devices, rooms) {
    const deviceStr = devices.length > 0 ? ` ${devices.join('、')}的` : '';
    const roomStr = rooms.length > 0 ? ` ${rooms.join('、')}的` : '';
    return `正在查询${roomStr}${deviceStr}${queryType}`;
  }

  interpretSchedule(devices, entities) {
    const deviceStr = devices.length > 0 ? devices.join('、') : '设备';
    const times = entities.filter(e => e.type === 'time');
    const timeStr = times.length > 0 ? `在 ${times[0].formatted || times[0].matchedText}` : '';
    return `正在定时${timeStr}操作${deviceStr}`;
  }

  interpretDelay(devices, entities) {
    const deviceStr = devices.length > 0 ? devices.join('、') : '设备';
    const durations = entities.filter(e => e.type === 'time' && e.subtype === 'relative');
    const durationStr = durations.length > 0 ? 
      ` ${durations[0].value} ${durations[0].unit === 'minute' ? '分钟' : durations[0].unit === 'hour' ? '小时' : '秒'}后` : '';
    return `正在设置${deviceStr}${durationStr}启动`;
  }

  interpretSmartSchedule(devices) {
    const deviceStr = devices.length > 0 ? devices.join('、') : '设备';
    return `正在为${deviceStr}安排最佳低碳时段`;
  }

  generateActions(result) {
    const { intent, entities, groupedEntities } = result;
    const actions = [];

    const devices = groupedEntities.device || [];
    const rooms = groupedEntities.room || [];
    const parameters = groupedEntities.parameter || [];
    const numbers = groupedEntities.number || [];
    const modes = groupedEntities.mode || [];
    const times = entities.filter(e => e.type === 'time');

    switch (intent) {
      case 'TURN_ON':
        actions.push({
          action: 'turn_on',
          targetDevices: devices.map(d => d.value),
          targetRooms: rooms.map(r => r.value),
          description: this.interpretTurnOn(devices.map(d => d.value), rooms.map(r => r.value))
        });
        break;

      case 'TURN_OFF':
        actions.push({
          action: 'turn_off',
          targetDevices: devices.map(d => d.value),
          targetRooms: rooms.map(r => r.value),
          description: this.interpretTurnOff(devices.map(d => d.value), rooms.map(r => r.value))
        });
        break;

      case 'TOGGLE':
        actions.push({
          action: 'toggle',
          targetDevices: devices.map(d => d.value),
          targetRooms: rooms.map(r => r.value),
          description: this.interpretToggle(devices.map(d => d.value), rooms.map(r => r.value))
        });
        break;

      case 'INCREASE':
      case 'DECREASE':
        const adjustDirection = intent === 'INCREASE' ? 'increase' : 'decrease';
        const adjustValue = numbers.length > 0 ? numbers[0].value : null;
        
        for (const param of parameters) {
          actions.push({
            action: 'adjust_parameter',
            parameter: param.value,
            direction: adjustDirection,
            value: adjustValue,
            targetDevices: devices.map(d => d.value),
            targetRooms: rooms.map(r => r.value)
          });
        }
        break;

      case 'SET_VALUE':
        for (const param of parameters) {
          const value = numbers.length > 0 ? numbers[0].value : null;
          const unit = numbers.length > 0 ? numbers[0].unit : null;
          
          actions.push({
            action: 'set_parameter',
            parameter: param.value,
            value,
            unit,
            targetDevices: devices.map(d => d.value),
            targetRooms: rooms.map(r => r.value)
          });
        }
        break;

      case 'ENABLE_ECO':
        actions.push({
          action: 'enable_eco_mode',
          targetDevices: devices.map(d => d.value),
          targetRooms: rooms.map(r => r.value),
          description: '启用节能模式'
        });
        break;

      case 'SET_MODE':
        for (const mode of modes) {
          actions.push({
            action: 'set_mode',
            mode: mode.value,
            targetDevices: devices.map(d => d.value),
            targetRooms: rooms.map(r => r.value)
          });
        }
        break;

      case 'SCENE_HOME':
      case 'SCENE_AWAY':
      case 'SCENE_SLEEP':
      case 'SCENE_MOVIE':
      case 'SCENE_READING':
      case 'SCENE_PARTY':
        const sceneName = intent.replace('SCENE_', '').toLowerCase();
        actions.push({
          action: 'activate_scene',
          scene: sceneName,
          description: `激活${this.getSceneDisplayName(sceneName)}模式`
        });
        break;

      case 'QUERY_STATUS':
      case 'QUERY_ENERGY':
      case 'QUERY_CARBON':
      case 'QUERY_REPORT':
      case 'QUERY_SUGGESTIONS':
        const queryType = intent.replace('QUERY_', '').toLowerCase();
        actions.push({
          action: 'query',
          queryType,
          targetDevices: devices.map(d => d.value),
          targetRooms: rooms.map(r => r.value)
        });
        break;

      case 'SCHEDULE_DEVICE':
      case 'DELAY_START':
      case 'SMART_SCHEDULE':
        const scheduleType = intent === 'SCHEDULE_DEVICE' ? 'absolute' : 
                            intent === 'DELAY_START' ? 'delay' : 'smart';
        actions.push({
          action: 'schedule',
          scheduleType,
          targetDevices: devices.map(d => d.value),
          times: times.map(t => ({
            subtype: t.subtype,
            value: t.formatted || t.value,
            unit: t.unit
          }))
        });
        break;

      default:
        actions.push({
          action: 'unknown',
          intent
        });
    }

    return actions;
  }

  getSceneDisplayName(scene) {
    const names = {
      home: '回家',
      away: '离家',
      sleep: '睡眠',
      movie: '影院',
      reading: '阅读',
      party: '派对'
    };
    return names[scene] || scene;
  }

  generateHelpText() {
    return `我可以帮您控制智能家居设备，以下是一些示例：

设备控制：
- "打开客厅灯"
- "关闭空调"
- "把客厅灯调亮"
- "把温度调到26度"

场景控制：
- "我回家了"
- "我出门了"
- "准备睡觉"
- "我要看电影"

查询功能：
- "查看当前能耗"
- "查询碳足迹报告"
- "有什么节能建议"

定时功能：
- "晚上8点开热水器"
- "30分钟后开洗衣机"
- "智能安排洗衣时间"`;
  }

  async processConversationMessage(conversationId, message) {
    const processResult = await this.dialogManager.processMessage(message, { conversationId });
    
    const parseResult = await this.parseCommand(message, { 
      conversationId,
      context: processResult.context 
    });

    const needsConfirmation = parseResult.followUpQuestions.some(q => q.type === 'confirmation');
    const hasMissingEntities = parseResult.followUpQuestions.some(q => q.type === 'missing_entity');

    const response = {
      content: parseResult.interpretation,
      intent: parseResult.intent,
      entities: parseResult.entities,
      actions: parseResult.actions,
      needsConfirmation,
      hasMissingEntities,
      followUpQuestions: parseResult.followUpQuestions,
      confidence: parseResult.confidence
    };

    const assistantMessage = await this.dialogManager.addResponse(conversationId, response);

    return {
      conversationId,
      messageId: assistantMessage.id,
      response: assistantMessage,
      parseResult
    };
  }

  setEdgeAIClient(client) {
    this.edgeAIClient = client;
  }

  start() {
    this.server.listen(this.port, () => {
      console.log(`NLP Service running on port ${this.port}`);
      console.log(`API available at http://localhost:${this.port}/api/v1/nlp`);
    });
  }

  stop() {
    this.server.close();
    console.log('NLP Service stopped');
  }
}

const nlpService = new NLPService();
nlpService.start();

module.exports = {
  NLPService,
  IntentRecognizer,
  EntityExtractor,
  DialogManager
};
