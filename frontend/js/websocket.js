(function() {
  'use strict';

  const SafeUtil = {
    isString(value) {
      return typeof value === 'string';
    },

    isNumber(value) {
      return typeof value === 'number' && !Number.isNaN(value);
    },

    isObject(value) {
      return value !== null && typeof value === 'object' && !Array.isArray(value);
    },

    isFunction(value) {
      return typeof value === 'function';
    },

    isPromise(value) {
      return value && SafeUtil.isFunction(value.then);
    },

    safeGet(obj, path, defaultValue) {
      if (!obj || !path) return defaultValue;
      
      const keys = path.split('.');
      let result = obj;
      
      for (const key of keys) {
        if (result === null || result === undefined) {
          return defaultValue;
        }
        result = result[key];
      }
      
      return result !== undefined ? result : defaultValue;
    },

    safeJSONParse(str, defaultValue) {
      try {
        return JSON.parse(str);
      } catch (e) {
        return defaultValue;
      }
    },

    safeJSONStringify(obj, defaultValue) {
      try {
        return JSON.stringify(obj);
      } catch (e) {
        return defaultValue;
      }
    },

    generateId() {
      return `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    },

    clamp(value, min, max) {
      return Math.min(Math.max(value, min), max);
    }
  };

  const ErrorHandler = {
    errors: [],
    maxErrors: 100,

    capture(error, context = {}) {
      const errorInfo = {
        timestamp: Date.now(),
        message: error?.message || String(error),
        stack: error?.stack,
        context: SafeUtil.safeJSONStringify(context, '{}'),
        type: error?.name || 'UnknownError'
      };

      this.errors.push(errorInfo);
      
      if (this.errors.length > this.maxErrors) {
        this.errors.shift();
      }

      console.error(`[ErrorHandler] ${errorInfo.type}: ${errorInfo.message}`, context);
      
      return errorInfo;
    },

    wrap(fn, context = {}) {
      return function(...args) {
        try {
          const result = fn.apply(this, args);
          
          if (SafeUtil.isPromise(result)) {
            return result.catch(error => {
              ErrorHandler.capture(error, context);
              throw error;
            });
          }
          
          return result;
        } catch (error) {
          ErrorHandler.capture(error, context);
          throw error;
        }
      };
    },

    safeExecute(fn, fallback, context = {}) {
      try {
        const result = fn();
        
        if (SafeUtil.isPromise(result)) {
          return result.catch(error => {
            ErrorHandler.capture(error, context);
            return fallback;
          });
        }
        
        return result;
      } catch (error) {
        ErrorHandler.capture(error, context);
        return fallback;
      }
    },

    getErrors(limit = 10) {
      return this.errors.slice(-limit);
    },

    clear() {
      this.errors = [];
    }
  };

  window.addEventListener('error', (event) => {
    ErrorHandler.capture(event.error, { 
      type: 'global_error',
      message: event.message,
      filename: event.filename,
      lineno: event.lineno
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    ErrorHandler.capture(event.reason, {
      type: 'unhandled_rejection',
      promise: event.promise
    });
  });

  class Lock {
    constructor() {
      this._locked = false;
      this._waiting = [];
    }

    acquire() {
      return new Promise((resolve) => {
        if (!this._locked) {
          this._locked = true;
          resolve();
        } else {
          this._waiting.push(resolve);
        }
      });
    }

    release() {
      if (this._waiting.length > 0) {
        const next = this._waiting.shift();
        next();
      } else {
        this._locked = false;
      }
    }

    get isLocked() {
      return this._locked;
    }
  }

  class MessageQueue {
    constructor(options = {}) {
      this._queue = [];
      this._maxSize = SafeUtil.safeGet(options, 'maxSize', 1000);
      this._maxAge = SafeUtil.safeGet(options, 'maxAge', 5 * 60 * 1000);
      this._onMessage = options.onMessage || null;
    }

    enqueue(message) {
      if (!SafeUtil.isObject(message)) {
        return false;
      }

      const item = {
        id: SafeUtil.generateId(),
        data: message,
        timestamp: Date.now(),
        retryCount: 0,
        maxRetries: 5
      };

      if (this._queue.length >= this._maxSize) {
        const removed = this._queue.shift();
        console.warn(`[MessageQueue] Queue full, dropping oldest message: ${removed.id}`);
      }

      this._queue.push(item);
      console.debug(`[MessageQueue] Enqueued message: ${item.id}, queue size: ${this._queue.length}`);

      return item.id;
    }

    dequeue() {
      this._cleanupExpired();
      
      if (this._queue.length === 0) {
        return null;
      }

      const item = this._queue.shift();
      item.retryCount++;

      return item;
    }

    peek() {
      this._cleanupExpired();
      return this._queue[0] || null;
    }

    requeue(item) {
      if (!item || item.retryCount >= item.maxRetries) {
        console.warn(`[MessageQueue] Message ${item?.id} exceeded max retries, dropping`);
        return false;
      }

      this._queue.unshift(item);
      console.debug(`[MessageQueue] Requeued message: ${item.id}, retry ${item.retryCount}`);
      return true;
    }

    _cleanupExpired() {
      const now = Date.now();
      const originalLength = this._queue.length;
      
      this._queue = this._queue.filter(item => 
        now - item.timestamp < this._maxAge
      );

      const removed = originalLength - this._queue.length;
      if (removed > 0) {
        console.warn(`[MessageQueue] Removed ${removed} expired messages`);
      }
    }

    get size() {
      return this._queue.length;
    }

    clear() {
      const cleared = this._queue.length;
      this._queue = [];
      console.log(`[MessageQueue] Cleared ${cleared} messages`);
    }

    getAll() {
      return [...this._queue];
    }
  }

  class Heartbeat {
    constructor(options = {}) {
      this._interval = SafeUtil.safeGet(options, 'interval', 30000);
      this._timeout = SafeUtil.safeGet(options, 'timeout', 10000);
      this._maxMissed = SafeUtil.safeGet(options, 'maxMissed', 3);
      
      this._intervalId = null;
      this._timeoutId = null;
      this._missedCount = 0;
      this._isRunning = false;
      
      this._onPing = options.onPing || (() => {});
      this._onPong = options.onPong || (() => {});
      this._onDead = options.onDead || (() => {});
    }

    start() {
      if (this._isRunning) {
        console.warn('[Heartbeat] Already running');
        return;
      }

      this._isRunning = true;
      this._missedCount = 0;
      
      console.log(`[Heartbeat] Starting with interval: ${this._interval}ms, timeout: ${this._timeout}ms`);

      this._startPing();
    }

    _startPing() {
      if (!this._isRunning) return;

      this._intervalId = setInterval(() => {
        if (!this._isRunning) return;
        
        this._sendPing();
      }, this._interval);

      this._sendPing();
    }

    _sendPing() {
      console.debug('[Heartbeat] Sending ping');
      
      this._timeoutId = setTimeout(() => {
        this._handleMissedPong();
      }, this._timeout);

      try {
        this._onPing();
      } catch (error) {
        ErrorHandler.capture(error, { context: 'heartbeat_ping' });
      }
    }

    receivedPong() {
      if (!this._isRunning) return;

      if (this._timeoutId) {
        clearTimeout(this._timeoutId);
        this._timeoutId = null;
      }

      this._missedCount = 0;
      
      console.debug('[Heartbeat] Received pong');
      
      try {
        this._onPong();
      } catch (error) {
        ErrorHandler.capture(error, { context: 'heartbeat_pong' });
      }
    }

    _handleMissedPong() {
      if (!this._isRunning) return;

      this._missedCount++;
      console.warn(`[Heartbeat] Missed pong #${this._missedCount}/${this._maxMissed}`);

      if (this._missedCount >= this._maxMissed) {
        console.error('[Heartbeat] Connection appears dead, triggering dead callback');
        this._isRunning = false;
        
        try {
          this._onDead();
        } catch (error) {
          ErrorHandler.capture(error, { context: 'heartbeat_dead' });
        }
      }
    }

    stop() {
      console.log('[Heartbeat] Stopping');
      
      this._isRunning = false;
      
      if (this._intervalId) {
        clearInterval(this._intervalId);
        this._intervalId = null;
      }
      
      if (this._timeoutId) {
        clearTimeout(this._timeoutId);
        this._timeoutId = null;
      }
      
      this._missedCount = 0;
    }

    get isRunning() {
      return this._isRunning;
    }

    get missedCount() {
      return this._missedCount;
    }
  }

  class ExponentialBackoff {
    constructor(options = {}) {
      this._initialDelay = SafeUtil.safeGet(options, 'initialDelay', 1000);
      this._maxDelay = SafeUtil.safeGet(options, 'maxDelay', 60000);
      this._multiplier = SafeUtil.safeGet(options, 'multiplier', 2);
      this._jitter = SafeUtil.safeGet(options, 'jitter', 0.1);
      
      this._attempts = 0;
    }

    nextDelay() {
      const delay = Math.min(
        this._initialDelay * Math.pow(this._multiplier, this._attempts),
        this._maxDelay
      );

      const jitterAmount = delay * this._jitter * (Math.random() * 2 - 1);
      const finalDelay = Math.max(0, delay + jitterAmount);

      this._attempts++;

      console.debug(`[ExponentialBackoff] Attempt ${this._attempts}, delay: ${Math.round(finalDelay)}ms`);

      return Math.round(finalDelay);
    }

    reset() {
      this._attempts = 0;
      console.debug('[ExponentialBackoff] Reset');
    }

    get attempts() {
      return this._attempts;
    }

    static delay(ms) {
      return new Promise(resolve => setTimeout(resolve, ms));
    }
  }

  class SafeWebSocket {
    constructor(name, url, options = {}) {
      if (!SafeUtil.isString(name) || name.trim() === '') {
        throw new Error('WebSocket name must be a non-empty string');
      }
      
      if (!SafeUtil.isString(url) || url.trim() === '') {
        throw new Error('WebSocket URL must be a non-empty string');
      }

      this._name = name;
      this._url = url;
      
      this._ws = null;
      this._lock = new Lock();
      this._messageQueue = new MessageQueue({
        maxSize: SafeUtil.safeGet(options, 'queueMaxSize', 1000),
        maxAge: SafeUtil.safeGet(options, 'queueMaxAge', 5 * 60 * 1000)
      });
      
      this._backoff = new ExponentialBackoff({
        initialDelay: SafeUtil.safeGet(options, 'reconnectInitialDelay', 1000),
        maxDelay: SafeUtil.safeGet(options, 'reconnectMaxDelay', 60000),
        multiplier: SafeUtil.safeGet(options, 'reconnectMultiplier', 2)
      });
      
      this._heartbeat = new Heartbeat({
        interval: SafeUtil.safeGet(options, 'heartbeatInterval', 30000),
        timeout: SafeUtil.safeGet(options, 'heartbeatTimeout', 10000),
        maxMissed: SafeUtil.safeGet(options, 'heartbeatMaxMissed', 3),
        onPing: () => this._sendPing(),
        onDead: () => this._handleDeadConnection()
      });

      this._isConnected = false;
      this._isClosing = false;
      this._shouldReconnect = SafeUtil.safeGet(options, 'autoReconnect', true);
      this._maxReconnectAttempts = SafeUtil.safeGet(options, 'maxReconnectAttempts', Infinity);
      
      this._eventListeners = new Map();
      this._reconnectTimeoutId = null;
      this._pendingResolves = [];

      this._eventListeners.set('open', new Set());
      this._eventListeners.set('close', new Set());
      this._eventListeners.set('error', new Set());
      this._eventListeners.set('message', new Set());
      this._eventListeners.set('reconnecting', new Set());
      this._eventListeners.set('reconnected', new Set());
      this._eventListeners.set('reconnectFailed', new Set());
    }

    async connect() {
      if (this._lock.isLocked) {
        console.warn(`[SafeWebSocket:${this._name}] Connection already in progress, waiting...`);
        return new Promise((resolve) => {
          this._pendingResolves.push(resolve);
        });
      }

      await this._lock.acquire();

      try {
        if (this._isConnected && this._ws && this._ws.readyState === WebSocket.OPEN) {
          console.log(`[SafeWebSocket:${this._name}] Already connected`);
          this._lock.release();
          return this._ws;
        }

        this._isClosing = false;
        
        console.log(`[SafeWebSocket:${this._name}] Connecting to: ${this._url}`);

        return await new Promise((resolve, reject) => {
          try {
            this._ws = new WebSocket(this._url);
            
            this._ws.onopen = (event) => {
              this._handleOpen(event);
              resolve(this._ws);
              this._resolvePending();
            };

            this._ws.onclose = (event) => {
              this._handleClose(event);
            };

            this._ws.onerror = (event) => {
              this._handleError(event);
              if (!this._isConnected) {
                reject(new Error(`WebSocket connection failed: ${this._name}`));
              }
            };

            this._ws.onmessage = (event) => {
              this._handleMessage(event);
            };
          } catch (error) {
            ErrorHandler.capture(error, { context: `websocket_connect:${this._name}` });
            reject(error);
          } finally {
            this._lock.release();
          }
        });
      } finally {
        if (this._lock.isLocked) {
          this._lock.release();
        }
      }
    }

    _resolvePending() {
      while (this._pendingResolves.length > 0) {
        const resolve = this._pendingResolves.shift();
        if (SafeUtil.isFunction(resolve)) {
          resolve(this._ws);
        }
      }
    }

    _handleOpen(event) {
      console.log(`[SafeWebSocket:${this._name}] Connected successfully`);
      
      this._isConnected = true;
      this._isClosing = false;
      this._backoff.reset();
      
      this._flushMessageQueue();
      this._heartbeat.start();
      
      this._emit('open', { 
        name: this._name, 
        url: this._url,
        timestamp: Date.now()
      });
    }

    _handleClose(event) {
      const wasConnected = this._isConnected;
      
      console.log(`[SafeWebSocket:${this._name}] Connection closed. wasClean: ${event.wasClean}, code: ${event.code}, reason: ${event.reason}`);
      
      this._isConnected = false;
      this._heartbeat.stop();
      
      if (this._reconnectTimeoutId) {
        clearTimeout(this._reconnectTimeoutId);
        this._reconnectTimeoutId = null;
      }

      this._emit('close', {
        name: this._name,
        code: event.code,
        reason: event.reason,
        wasClean: event.wasClean,
        wasConnected,
        timestamp: Date.now()
      });

      if (this._shouldReconnect && !this._isClosing && !event.wasClean) {
        this._attemptReconnect();
      }
    }

    _handleError(event) {
      console.error(`[SafeWebSocket:${this._name}] WebSocket error`);
      
      this._emit('error', {
        name: this._name,
        event,
        timestamp: Date.now()
      });
    }

    _handleMessage(event) {
      try {
        const data = SafeUtil.safeJSONParse(event.data, event.data);
        
        if (data && data.type === 'pong') {
          this._heartbeat.receivedPong();
          return;
        }

        this._emit('message', {
          name: this._name,
          data,
          raw: event.data,
          timestamp: Date.now()
        });
      } catch (error) {
        ErrorHandler.capture(error, { 
          context: `websocket_message:${this._name}`,
          rawData: event.data?.substring(0, 100)
        });
      }
    }

    _handleDeadConnection() {
      console.error(`[SafeWebSocket:${this._name}] Connection detected as dead by heartbeat`);
      
      if (this._ws) {
        try {
          this._ws.close();
        } catch (error) {
          ErrorHandler.capture(error, { context: `websocket_dead_close:${this._name}` });
        }
      }
    }

    async _attemptReconnect() {
      if (this._isClosing || !this._shouldReconnect) {
        return;
      }

      if (this._backoff.attempts >= this._maxReconnectAttempts) {
        console.error(`[SafeWebSocket:${this._name}] Max reconnect attempts reached (${this._maxReconnectAttempts})`);
        
        this._emit('reconnectFailed', {
          name: this._name,
          maxAttempts: this._maxReconnectAttempts,
          timestamp: Date.now()
        });
        
        return;
      }

      const delay = this._backoff.nextDelay();
      const attempt = this._backoff.attempts;

      console.log(`[SafeWebSocket:${this._name}] Scheduling reconnect attempt #${attempt} in ${delay}ms`);

      this._emit('reconnecting', {
        name: this._name,
        attempt,
        delay,
        timestamp: Date.now()
      });

      this._reconnectTimeoutId = setTimeout(async () => {
        if (this._isClosing) return;

        try {
          console.log(`[SafeWebSocket:${this._name}] Attempting reconnect #${attempt}...`);
          await this.connect();
          
          console.log(`[SafeWebSocket:${this._name}] Reconnected successfully after ${attempt} attempts`);
          
          this._emit('reconnected', {
            name: this._name,
            attempt,
            timestamp: Date.now()
          });
          
        } catch (error) {
          ErrorHandler.capture(error, { 
            context: `websocket_reconnect:${this._name}`,
            attempt
          });
          
          this._attemptReconnect();
        }
      }, delay);
    }

    _sendPing() {
      if (!this._isConnected || !this._ws) return;

      try {
        const pingMessage = { type: 'ping', timestamp: Date.now() };
        this._ws.send(SafeUtil.safeJSONStringify(pingMessage));
        console.debug(`[SafeWebSocket:${this._name}] Sent ping`);
      } catch (error) {
        ErrorHandler.capture(error, { context: `websocket_ping:${this._name}` });
      }
    }

    _flushMessageQueue() {
      if (this._messageQueue.size === 0) return;

      console.log(`[SafeWebSocket:${this._name}] Flushing message queue (${this._messageQueue.size} messages)`);

      let item;
      let sentCount = 0;
      let failedCount = 0;

      while ((item = this._messageQueue.dequeue()) !== null) {
        const sent = this._sendNow(item.data);
        
        if (sent) {
          sentCount++;
        } else {
          const requeued = this._messageQueue.requeue(item);
          if (!requeued) {
            failedCount++;
          }
        }
      }

      console.log(`[SafeWebSocket:${this._name}] Queue flush complete: sent=${sentCount}, failed=${failedCount}`);
    }

    _sendNow(data) {
      if (!this._isConnected || !this._ws || this._ws.readyState !== WebSocket.OPEN) {
        return false;
      }

      try {
        const message = SafeUtil.safeJSONStringify(data);
        if (!message) {
          console.warn(`[SafeWebSocket:${this._name}] Failed to serialize message`);
          return false;
        }
        
        this._ws.send(message);
        return true;
      } catch (error) {
        ErrorHandler.capture(error, { context: `websocket_send:${this._name}` });
        return false;
      }
    }

    send(data) {
      if (!SafeUtil.isObject(data) && !SafeUtil.isString(data)) {
        console.warn(`[SafeWebSocket:${this._name}] Invalid message data, must be object or string`);
        return false;
      }

      if (this._isConnected && this._ws && this._ws.readyState === WebSocket.OPEN) {
        const sent = this._sendNow(data);
        if (sent) {
          console.debug(`[SafeWebSocket:${this._name}] Sent message directly`);
          return true;
        }
      }

      const messageId = this._messageQueue.enqueue(data);
      console.debug(`[SafeWebSocket:${this._name}] Queued message: ${messageId}`);
      
      return messageId !== false;
    }

    async close(code = 1000, reason = 'User initiated close') {
      console.log(`[SafeWebSocket:${this._name}] Closing connection. code: ${code}, reason: ${reason}`);
      
      this._isClosing = true;
      this._shouldReconnect = false;
      
      if (this._reconnectTimeoutId) {
        clearTimeout(this._reconnectTimeoutId);
        this._reconnectTimeoutId = null;
      }

      this._heartbeat.stop();

      if (this._ws) {
        try {
          this._ws.close(code, reason);
        } catch (error) {
          ErrorHandler.capture(error, { context: `websocket_close:${this._name}` });
        }
      }

      this._ws = null;
      this._isConnected = false;
    }

    on(event, listener) {
      if (!SafeUtil.isFunction(listener)) {
        console.warn(`[SafeWebSocket:${this._name}] Listener must be a function`);
        return () => {};
      }

      if (!this._eventListeners.has(event)) {
        this._eventListeners.set(event, new Set());
      }

      this._eventListeners.get(event).add(listener);

      return () => this.off(event, listener);
    }

    off(event, listener) {
      if (this._eventListeners.has(event)) {
        this._eventListeners.get(event).delete(listener);
      }
    }

    _emit(event, data) {
      if (!this._eventListeners.has(event)) {
        return;
      }

      const listeners = this._eventListeners.get(event);
      
      listeners.forEach(listener => {
        try {
          listener(data);
        } catch (error) {
          ErrorHandler.capture(error, { 
            context: `websocket_event:${this._name}:${event}` 
          });
        }
      });
    }

    get name() {
      return this._name;
    }

    get url() {
      return this._url;
    }

    get isConnected() {
      return this._isConnected && this._ws && this._ws.readyState === WebSocket.OPEN;
    }

    get isConnecting() {
      return this._ws && this._ws.readyState === WebSocket.CONNECTING;
    }

    get isClosing() {
      return this._isClosing;
    }

    get queueSize() {
      return this._messageQueue.size;
    }

    get reconnectAttempts() {
      return this._backoff.attempts;
    }

    clearQueue() {
      this._messageQueue.clear();
    }
  }

  class WebSocketManager {
    constructor(options = {}) {
      this._connections = new Map();
      this._options = options;
    }

    create(name, url, options = {}) {
      if (this._connections.has(name)) {
        console.warn(`[WebSocketManager] Connection "${name}" already exists, returning existing`);
        return this._connections.get(name);
      }

      const mergedOptions = { ...this._options, ...options };
      const connection = new SafeWebSocket(name, url, mergedOptions);
      
      this._connections.set(name, connection);
      
      console.log(`[WebSocketManager] Created connection: ${name}`);
      
      return connection;
    }

    get(name) {
      return this._connections.get(name) || null;
    }

    async connect(name, url, options = {}) {
      let connection = this._connections.get(name);
      
      if (!connection) {
        connection = this.create(name, url, options);
      }
      
      return await connection.connect();
    }

    send(name, data) {
      const connection = this._connections.get(name);
      
      if (!connection) {
        console.warn(`[WebSocketManager] Connection "${name}" not found, message queued but will not be sent until connection is created`);
        return false;
      }
      
      return connection.send(data);
    }

    async close(name, code, reason) {
      const connection = this._connections.get(name);
      
      if (!connection) {
        console.warn(`[WebSocketManager] Connection "${name}" not found`);
        return false;
      }
      
      await connection.close(code, reason);
      this._connections.delete(name);
      
      console.log(`[WebSocketManager] Closed connection: ${name}`);
      return true;
    }

    closeAll(code, reason) {
      const closePromises = [];
      
      for (const [name, connection] of this._connections) {
        closePromises.push(connection.close(code, reason));
      }
      
      return Promise.all(closePromises).then(() => {
        this._connections.clear();
        console.log(`[WebSocketManager] Closed all connections`);
      });
    }

    isConnected(name) {
      const connection = this._connections.get(name);
      return connection ? connection.isConnected : false;
    }

    getConnectionNames() {
      return Array.from(this._connections.keys());
    }

    getStatistics() {
      const stats = {
        totalConnections: this._connections.size,
        connected: 0,
        connecting: 0,
        closed: 0,
        connections: []
      };

      for (const [name, conn] of this._connections) {
        const connStats = {
          name,
          isConnected: conn.isConnected,
          isConnecting: conn.isConnecting,
          queueSize: conn.queueSize,
          reconnectAttempts: conn.reconnectAttempts
        };

        if (conn.isConnected) stats.connected++;
        else if (conn.isConnecting) stats.connecting++;
        else stats.closed++;

        stats.connections.push(connStats);
      }

      return stats;
    }
  }

  class DataStream {
    constructor(options = {}) {
      this._subscribers = new Map();
      this._dataBuffers = new Map();
      this._maxBufferSize = SafeUtil.safeGet(options, 'maxBufferSize', 100);
    }

    subscribe(channel, callback) {
      if (!SafeUtil.isString(channel) || channel.trim() === '') {
        console.warn('[DataStream] Channel must be a non-empty string');
        return () => {};
      }

      if (!SafeUtil.isFunction(callback)) {
        console.warn('[DataStream] Callback must be a function');
        return () => {};
      }

      if (!this._subscribers.has(channel)) {
        this._subscribers.set(channel, new Set());
      }

      this._subscribers.get(channel).add(callback);

      console.debug(`[DataStream] Subscribed to channel: ${channel}`);

      return () => this.unsubscribe(channel, callback);
    }

    unsubscribe(channel, callback) {
      if (this._subscribers.has(channel)) {
        this._subscribers.get(channel).delete(callback);
        console.debug(`[DataStream] Unsubscribed from channel: ${channel}`);
      }
    }

    publish(channel, data) {
      if (!SafeUtil.isString(channel) || channel.trim() === '') {
        console.warn('[DataStream] Cannot publish to invalid channel');
        return false;
      }

      this._addToBuffer(channel, data);

      if (this._subscribers.has(channel)) {
        const subscribers = this._subscribers.get(channel);
        
        subscribers.forEach(callback => {
          try {
            callback(data);
          } catch (error) {
            ErrorHandler.capture(error, { 
              context: `datastream_subscriber:${channel}` 
            });
          }
        });
      }

      return true;
    }

    _addToBuffer(channel, data) {
      if (!this._dataBuffers.has(channel)) {
        this._dataBuffers.set(channel, []);
      }

      const buffer = this._dataBuffers.get(channel);
      
      buffer.push({
        data,
        timestamp: Date.now()
      });

      while (buffer.length > this._maxBufferSize) {
        buffer.shift();
      }
    }

    getBuffer(channel, limit = 50) {
      if (!SafeUtil.isNumber(limit) || limit <= 0) {
        limit = 50;
      }

      const buffer = this._dataBuffers.get(channel) || [];
      return buffer.slice(-limit);
    }

    getLatest(channel) {
      const buffer = this._dataBuffers.get(channel);
      
      if (buffer && buffer.length > 0) {
        return buffer[buffer.length - 1].data;
      }
      
      return null;
    }

    clearBuffer(channel) {
      if (this._dataBuffers.has(channel)) {
        const cleared = this._dataBuffers.get(channel).length;
        this._dataBuffers.set(channel, []);
        console.debug(`[DataStream] Cleared ${cleared} items from channel: ${channel}`);
        return cleared;
      }
      return 0;
    }

    clearAllBuffers() {
      let totalCleared = 0;
      
      for (const [channel, buffer] of this._dataBuffers) {
        totalCleared += buffer.length;
      }

      this._dataBuffers.clear();
      
      console.debug(`[DataStream] Cleared all buffers (${totalCleared} items)`);
      return totalCleared;
    }

    getChannels() {
      return Array.from(this._subscribers.keys());
    }

    getSubscriberCount(channel) {
      const subscribers = this._subscribers.get(channel);
      return subscribers ? subscribers.size : 0;
    }
  }

  const DOMHelper = {
    getElement(id) {
      return ErrorHandler.safeExecute(
        () => document.getElementById(id),
        null,
        { context: `dom_get_element:${id}` }
      );
    },

    safeUpdate(id, updater) {
      return ErrorHandler.safeExecute(() => {
        const element = document.getElementById(id);
        if (!element) {
          console.debug(`[DOMHelper] Element not found: ${id}`);
          return false;
        }
        updater(element);
        return true;
      }, false, { context: `dom_update:${id}` });
    },

    safeQuerySelector(selector, scope = document) {
      return ErrorHandler.safeExecute(
        () => scope.querySelector(selector),
        null,
        { context: `dom_query:${selector}` }
      );
    },

    safeQuerySelectorAll(selector, scope = document) {
      return ErrorHandler.safeExecute(
        () => Array.from(scope.querySelectorAll(selector)),
        [],
        { context: `dom_query_all:${selector}` }
      );
    },

    setClass(element, className, add) {
      return ErrorHandler.safeExecute(() => {
        if (!element) return false;
        
        if (add) {
          element.classList.add(className);
        } else {
          element.classList.remove(className);
        }
        return true;
      }, false, { context: `dom_class:${className}` });
    },

    setText(element, text) {
      return ErrorHandler.safeExecute(() => {
        if (!element) return false;
        element.textContent = String(text);
        return true;
      }, false, { context: `dom_text` });
    }
  };

  const SafeConfig = {
    _config: null,
    _defaults: {
      websocket: {
        simulator: 'ws://localhost:8002',
        nlp: 'ws://localhost:8003',
        gateway: 'ws://localhost:8000'
      },
      polling: {
        interval: 5000
      },
      charts: {
        maxDataPoints: 50,
        updateInterval: 3000
      }
    },

    init(config) {
      this._config = config || {};
      console.log('[SafeConfig] Initialized');
    },

    get(path, defaultValue) {
      const value = SafeUtil.safeGet(this._config, path);
      
      if (value !== undefined) {
        return value;
      }

      const defaultVal = SafeUtil.safeGet(this._defaults, path);
      
      return defaultVal !== undefined ? defaultVal : defaultValue;
    },

    getWebsocketUrl(name) {
      return this.get(`websocket.${name}`, this._defaults.websocket[name]);
    },

    has(path) {
      return SafeUtil.safeGet(this._config, path) !== undefined;
    }
  };

  const wsManager = new WebSocketManager({
    autoReconnect: true,
    maxReconnectAttempts: Infinity,
    reconnectInitialDelay: 1000,
    reconnectMaxDelay: 60000,
    reconnectMultiplier: 2,
    heartbeatInterval: 30000,
    heartbeatTimeout: 10000,
    heartbeatMaxMissed: 3,
    queueMaxSize: 1000,
    queueMaxAge: 5 * 60 * 1000
  });

  const dataStream = new DataStream({
    maxBufferSize: 100
  });

  function updateConnectionStatus(connected) {
    DOMHelper.safeUpdate('statusDot', (element) => {
      if (connected) {
        element.className = 'status-dot connected';
      } else {
        element.className = 'status-dot disconnected';
      }
    });

    DOMHelper.safeUpdate('statusText', (element) => {
      element.textContent = connected ? '已连接' : '已断开';
    });
  }

  function setupConnectionListeners(connection, name) {
    connection.on('open', (data) => {
      console.log(`[Connection:${name}] Opened`);
      dataStream.publish('system:connection', { 
        name, 
        status: 'connected',
        timestamp: Date.now()
      });
      
      const stats = wsManager.getStatistics();
      updateConnectionStatus(stats.connected > 0);
    });

    connection.on('close', (data) => {
      console.log(`[Connection:${name}] Closed. wasClean: ${data.wasClean}, code: ${data.code}`);
      dataStream.publish('system:connection', { 
        name, 
        status: 'disconnected',
        code: data.code,
        wasClean: data.wasClean,
        timestamp: Date.now()
      });
      
      const stats = wsManager.getStatistics();
      updateConnectionStatus(stats.connected > 0);
    });

    connection.on('error', (data) => {
      console.error(`[Connection:${name}] Error`);
      dataStream.publish('system:error', { 
        name,
        error: data.error,
        timestamp: Date.now()
      });
    });

    connection.on('reconnecting', (data) => {
      console.log(`[Connection:${name}] Reconnecting. Attempt ${data.attempt}, delay: ${data.delay}ms`);
      dataStream.publish('system:reconnecting', {
        name,
        attempt: data.attempt,
        delay: data.delay,
        timestamp: Date.now()
      });
    });

    connection.on('reconnected', (data) => {
      console.log(`[Connection:${name}] Reconnected after ${data.attempt} attempts`);
      dataStream.publish('system:reconnected', {
        name,
        attempt: data.attempt,
        timestamp: Date.now()
      });
      
      const stats = wsManager.getStatistics();
      updateConnectionStatus(stats.connected > 0);
    });

    connection.on('reconnectFailed', (data) => {
      console.error(`[Connection:${name}] Reconnect failed after ${data.maxAttempts} attempts`);
      dataStream.publish('system:reconnect_failed', {
        name,
        maxAttempts: data.maxAttempts,
        timestamp: Date.now()
      });
    });

    connection.on('message', (data) => {
      handleWebSocketMessage(name, data.data);
    });
  }

  function handleWebSocketMessage(name, data) {
    console.debug(`[WebSocket:${name}] Received message:`, data);

    if (!SafeUtil.isObject(data)) {
      console.debug(`[WebSocket:${name}] Message is not an object, ignoring`);
      return;
    }

    const messageType = data.type;

    switch (name) {
      case 'simulator':
        handleSimulatorMessage(data, messageType);
        break;
      case 'nlp':
        handleNlpMessage(data, messageType);
        break;
      case 'gateway':
        handleGatewayMessage(data, messageType);
        break;
      default:
        dataStream.publish(`websocket:${name}:${messageType || 'unknown'}`, data);
    }
  }

  function handleSimulatorMessage(data, messageType) {
    switch (messageType) {
      case 'sensor_reading':
        if (SafeUtil.isObject(data.data)) {
          const sensorType = data.data.sensorType;
          if (sensorType) {
            dataStream.publish(`sensor:${sensorType}`, data.data);
          }
          dataStream.publish('sensors:update', data.data);
        }
        break;

      case 'device_updated':
        if (SafeUtil.isObject(data.data)) {
          const deviceId = data.data.id;
          if (deviceId) {
            dataStream.publish(`device:${deviceId}`, data.data);
          }
          dataStream.publish('devices:update', data.data);
        }
        break;

      case 'motion_detected':
        if (SafeUtil.isObject(data.data)) {
          dataStream.publish('motion:detected', data.data);
        }
        break;

      case 'occupancy_changed':
        if (SafeUtil.isObject(data.data)) {
          dataStream.publish('occupancy:changed', data.data);
        }
        break;

      default:
        dataStream.publish(`simulator:${messageType || 'unknown'}`, data);
    }
  }

  function handleNlpMessage(data, messageType) {
    switch (messageType) {
      case 'parse_result':
        dataStream.publish('nlp:parsed', data);
        break;
      case 'conversation_result':
        dataStream.publish('nlp:conversation', data);
        break;
      default:
        dataStream.publish(`nlp:${messageType || 'unknown'}`, data);
    }
  }

  function handleGatewayMessage(data, messageType) {
    dataStream.publish(`gateway:${messageType || 'unknown'}`, data);
  }

  async function initWebSocketConnections() {
    console.log('[WebSocket] Initializing connections...');

    const connectionsToCreate = [
      { name: 'simulator', urlKey: 'simulator', required: false },
      { name: 'nlp', urlKey: 'nlp', required: false },
      { name: 'gateway', urlKey: 'gateway', required: false }
    ];

    for (const { name, urlKey, required } of connectionsToCreate) {
      try {
        let url = null;

        if (typeof CONFIG !== 'undefined') {
          SafeConfig.init(CONFIG);
          url = SafeConfig.getWebsocketUrl(urlKey);
        } else {
          console.warn(`[WebSocket] CONFIG not available, using defaults for ${name}`);
          url = SafeConfig.getWebsocketUrl(urlKey);
        }

        if (!url) {
          if (required) {
            throw new Error(`No URL configured for connection: ${name}`);
          }
          console.warn(`[WebSocket] No URL configured for optional connection: ${name}, skipping`);
          continue;
        }

        const connection = wsManager.create(name, url);
        setupConnectionListeners(connection, name);

        console.log(`[WebSocket] Attempting connection to ${name}: ${url}`);
        
        connection.connect().catch((error) => {
          console.warn(`[WebSocket] Initial connection to ${name} failed: ${error.message}, will retry automatically`);
        });

      } catch (error) {
        ErrorHandler.capture(error, { context: `websocket_init:${name}` });
        
        if (required) {
          throw error;
        }
      }
    }

    setTimeout(() => {
      const simulatorConn = wsManager.get('simulator');
      if (simulatorConn && simulatorConn.isConnected) {
        console.log('[WebSocket] Subscribing to simulator channels...');
        simulatorConn.send({ type: 'subscribe', channel: 'devices' });
        simulatorConn.send({ type: 'subscribe', channel: 'sensors' });
      } else {
        console.log('[WebSocket] Simulator not connected, will subscribe on reconnect');
        
        const simConn = wsManager.get('simulator');
        if (simConn) {
          const onReconnected = () => {
            console.log('[WebSocket] Reconnected, subscribing to simulator channels...');
            simConn.send({ type: 'subscribe', channel: 'devices' });
            simConn.send({ type: 'subscribe', channel: 'sensors' });
          };
          
          simConn.on('reconnected', onReconnected);
          simConn.on('open', onReconnected);
        }
      }
    }, 500);

    console.log('[WebSocket] Connection initialization complete');
    console.log('[WebSocket] Stats:', wsManager.getStatistics());
  }

  function setupGlobalErrorHandlers() {
    window.addEventListener('error', (event) => {
      console.error('[GlobalError] Uncaught error:', event.error);
    });

    window.addEventListener('unhandledrejection', (event) => {
      console.error('[GlobalError] Unhandled promise rejection:', event.reason);
    });

    console.log('[GlobalError] Handlers installed');
  }

  window.SafeWebSocket = SafeWebSocket;
  window.WebSocketManager = WebSocketManager;
  window.DataStream = DataStream;
  window.ExponentialBackoff = ExponentialBackoff;
  window.Heartbeat = Heartbeat;
  window.MessageQueue = MessageQueue;
  window.Lock = Lock;
  window.ErrorHandler = ErrorHandler;
  window.SafeUtil = SafeUtil;
  window.SafeConfig = SafeConfig;
  window.DOMHelper = DOMHelper;
  window.wsManager = wsManager;
  window.dataStream = dataStream;
  window.initWebSocketConnections = initWebSocketConnections;
  window.setupGlobalErrorHandlers = setupGlobalErrorHandlers;
  window.updateConnectionStatus = updateConnectionStatus;

  console.log('[WebSocketModule] Loaded successfully');
})();
