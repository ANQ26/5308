const EventEmitter = require('events');

class DialogManager extends EventEmitter {
  constructor(options = {}) {
    super();
    this.maxHistorySize = options.maxHistorySize || 20;
    this.contextTTL = options.contextTTL || 5 * 60 * 1000;
    
    this.conversations = new Map();
    this.currentConversationId = null;
    this.globalContext = {
      lastAction: null,
      lastDevice: null,
      lastRoom: null,
      pendingAction: null,
      pendingConfirmation: null
    };
  }

  startConversation(userId = 'default') {
    const conversationId = `conv_${Date.now()}_${userId}`;
    
    const conversation = {
      id: conversationId,
      userId,
      startTime: Date.now(),
      messages: [],
      context: {
        ...this.globalContext,
        conversationStart: Date.now()
      },
      state: 'active'
    };

    this.conversations.set(conversationId, conversation);
    this.currentConversationId = conversationId;

    this.emit('conversation:started', { conversationId, userId });
    return conversationId;
  }

  async processMessage(message, options = {}) {
    const conversationId = options.conversationId || this.currentConversationId;
    
    if (!conversationId || !this.conversations.has(conversationId)) {
      const newId = this.startConversation(options.userId);
      return this.processMessage(message, { ...options, conversationId: newId });
    }

    const conversation = this.conversations.get(conversationId);
    
    const userMessage = {
      id: `msg_${Date.now()}`,
      type: 'user',
      content: message,
      timestamp: Date.now(),
      metadata: options.metadata || {}
    };

    conversation.messages.push(userMessage);
    this.trimHistory(conversation);

    const context = this.buildContext(conversation);

    this.emit('message:received', { conversationId, message, context });

    return {
      conversationId,
      messageId: userMessage.id,
      context
    };
  }

  async addResponse(conversationId, response) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) {
      throw new Error('Conversation not found');
    }

    const assistantMessage = {
      id: `msg_${Date.now()}`,
      type: 'assistant',
      content: response.content,
      intent: response.intent,
      entities: response.entities,
      actions: response.actions,
      needsConfirmation: response.needsConfirmation,
      confirmationOptions: response.confirmationOptions,
      timestamp: Date.now()
    };

    conversation.messages.push(assistantMessage);
    this.trimHistory(conversation);

    if (response.intent) {
      conversation.context.lastIntent = response.intent;
    }
    if (response.actions && response.actions.length > 0) {
      conversation.context.lastAction = response.actions[0];
    }
    if (response.needsConfirmation) {
      conversation.context.pendingConfirmation = {
        response,
        timestamp: Date.now()
      };
    }

    this.emit('message:sent', { conversationId, response: assistantMessage });

    return assistantMessage;
  }

  buildContext(conversation) {
    const context = {
      conversationId: conversation.id,
      userId: conversation.userId,
      conversationDuration: Date.now() - conversation.startTime,
      messageCount: conversation.messages.length,
      ...conversation.context
    };

    const recentMessages = conversation.messages.slice(-5);
    context.recentIntents = recentMessages
      .filter(m => m.type === 'assistant' && m.intent)
      .map(m => m.intent);

    if (context.recentIntents.length > 0) {
      context.previousIntent = context.recentIntents[context.recentIntents.length - 1];
    }

    return context;
  }

  trimHistory(conversation) {
    while (conversation.messages.length > this.maxHistorySize) {
      conversation.messages.shift();
    }
  }

  getConversation(conversationId) {
    return this.conversations.get(conversationId);
  }

  getCurrentConversation() {
    if (!this.currentConversationId) return null;
    return this.conversations.get(this.currentConversationId);
  }

  endConversation(conversationId = this.currentConversationId) {
    if (!conversationId) return false;

    const conversation = this.conversations.get(conversationId);
    if (!conversation) return false;

    conversation.state = 'ended';
    conversation.endTime = Date.now();

    this.emit('conversation:ended', { 
      conversationId, 
      duration: conversation.endTime - conversation.startTime,
      messageCount: conversation.messages.length
    });

    if (this.currentConversationId === conversationId) {
      this.currentConversationId = null;
    }

    return true;
  }

  setContext(conversationId, key, value) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) return false;

    conversation.context[key] = value;
    this.emit('context:updated', { conversationId, key, value });
    return true;
  }

  getContext(conversationId, key) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) return undefined;

    return key ? conversation.context[key] : conversation.context;
  }

  clearContext(conversationId) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) return false;

    conversation.context = {
      conversationStart: conversation.startTime
    };
    return true;
  }

  isExpectingConfirmation(conversationId = this.currentConversationId) {
    if (!conversationId) return false;

    const conversation = this.conversations.get(conversationId);
    if (!conversation || !conversation.context.pendingConfirmation) return false;

    const { timestamp } = conversation.context.pendingConfirmation;
    return (Date.now() - timestamp) < this.contextTTL;
  }

  getPendingConfirmation(conversationId = this.currentConversationId) {
    if (!conversationId) return null;

    const conversation = this.conversations.get(conversationId);
    if (!conversation) return null;

    return conversation.context.pendingConfirmation;
  }

  confirmAction(conversationId = this.currentConversationId, confirmed = true) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation || !conversation.context.pendingConfirmation) {
      return { success: false, reason: 'No pending confirmation' };
    }

    const pending = conversation.context.pendingConfirmation;
    conversation.context.pendingConfirmation = null;

    this.emit('action:confirmed', { 
      conversationId, 
      confirmed,
      action: pending.response 
    });

    return {
      success: true,
      confirmed,
      action: pending.response
    };
  }

  setGlobalContext(key, value) {
    this.globalContext[key] = value;
  }

  getGlobalContext(key) {
    return key ? this.globalContext[key] : this.globalContext;
  }

  getConversationHistory(conversationId, limit = 20) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) return [];

    return conversation.messages.slice(-limit);
  }

  getActiveConversations() {
    const active = [];
    this.conversations.forEach((conv, id) => {
      if (conv.state === 'active') {
        active.push({
          id,
          userId: conv.userId,
          startTime: conv.startTime,
          messageCount: conv.messages.length
        });
      }
    });
    return active;
  }

  cleanupStaleConversations(maxAge = 30 * 60 * 1000) {
    const now = Date.now();
    const cleaned = [];

    this.conversations.forEach((conv, id) => {
      const age = now - conv.startTime;
      if (age > maxAge && conv.state === 'active') {
        this.endConversation(id);
        cleaned.push(id);
      }
    });

    return cleaned;
  }

  generateFollowUpQuestions(intent, entities, context) {
    const followUps = [];

    const missingEntities = this.detectMissingEntities(intent, entities);

    for (const missing of missingEntities) {
      followUps.push({
        type: 'missing_entity',
        entity: missing,
        question: this.generateEntityQuestion(missing)
      });
    }

    if (this.needsConfirmation(intent, entities)) {
      followUps.push({
        type: 'confirmation',
        question: this.generateConfirmationQuestion(intent, entities)
      });
    }

    return followUps;
  }

  detectMissingEntities(intent, entities) {
    const entityRequirements = {
      'TURN_ON': ['device'],
      'TURN_OFF': ['device'],
      'SET_VALUE': ['parameter', 'value'],
      'INCREASE': ['parameter'],
      'DECREASE': ['parameter'],
      'SCHEDULE_DEVICE': ['device', 'time'],
      'QUERY_STATUS': [],
      'QUERY_ENERGY': [],
      'QUERY_CARBON': []
    };

    const required = entityRequirements[intent] || [];
    const present = entities.map(e => e.type);

    return required.filter(r => !present.includes(r));
  }

  generateEntityQuestion(entityType) {
    const questions = {
      'device': '您想控制哪个设备？',
      'room': '您想控制哪个房间的设备？',
      'parameter': '您想调整哪个参数？',
      'value': '您想设置为多少？',
      'time': '您想设置在什么时间？',
      'mode': '您想设置什么模式？'
    };

    return questions[entityType] || `请提供${entityType}信息`;
  }

  needsConfirmation(intent, entities) {
    const highRiskIntents = [
      'TURN_OFF',
      'SCHEDULE_DEVICE',
      'SET_VALUE'
    ];

    if (highRiskIntents.includes(intent)) {
      const hasMultipleDevices = entities.filter(e => e.type === 'device').length > 1;
      const hasVagueReference = entities.some(e => e.type === 'vague_reference');
      
      return hasMultipleDevices || hasVagueReference;
    }

    return false;
  }

  generateConfirmationQuestion(intent, entities) {
    const devices = entities.filter(e => e.type === 'device').map(e => e.value);
    const rooms = entities.filter(e => e.type === 'room').map(e => e.value);

    const intentDescriptions = {
      'TURN_OFF': `确认要关闭${devices.join('、')}吗？`,
      'TURN_ON': `确认要打开${devices.join('、')}吗？`,
      'SET_VALUE': `确认要修改设置吗？`,
      'SCHEDULE_DEVICE': `确认要定时操作${devices.join('、')}吗？`
    };

    return intentDescriptions[intent] || '确认执行此操作吗？';
  }

  getStatistics() {
    return {
      totalConversations: this.conversations.size,
      activeConversations: this.getActiveConversations().length,
      currentConversationId: this.currentConversationId
    };
  }
}

module.exports = DialogManager;
