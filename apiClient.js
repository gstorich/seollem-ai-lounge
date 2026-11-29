(function (window) {
  const hosted = window.location.protocol.startsWith('http');
  const API_BASE = hosted ? `${window.location.origin}/api` : 'http://localhost:4000/api';
  let authToken = localStorage.getItem('seollem_auth_token') || '';
  function accountChangedError() { const e = new Error('계정이 변경되어 요청을 중단했습니다.'); e.code = 'ACCOUNT_CHANGED'; e.status = 400; return e; }
  function sameSessionOwner(a,b) { if(a===b)return true;const left=tokenOwner(a),right=tokenOwner(b);return Boolean(left&&right&&left===right); }
  let connected = false;
  let guestInit = null;
  let pending = null;
  // Keep an ambiguous match request stable for a user-initiated retry in this
  // tab. A committed response may have been lost after the server selected.
  let uncertainMatch = null;
  let timer = null;
  let saving = Promise.resolve();
  let paused = false;
  let roomFingerprints = new Map();
  let accountFingerprint = '';
  const accountSignature = value => JSON.stringify({metCharIds:value.metCharIds||[],matchFilter:value.matchFilter||{},prevCharId:value.prevCharId||null});
  let catalogVersion='';
  let cachedDeviceId = '';
  // Request IDs stay in memory only; they are never included in analytics.
  // This prevents a recovered or repeated success from counting twice in a tab.
  const emittedProductRequests = new Set();
  function emitProductEvent(route,data,body){
   try {
    const events={'/chat/send':'chat_message_sent','/match/request':'match_started','/chat/gift':'gift_sent','/support/tickets':'support_created'};
    let event=events[route];
    if(route==='/auth/verify-otp')event=data.bonusAwarded?'phone_verified':'phone_login';
    if(!event)return;
    const requestId=body?.messageId||body?.requestId;
    if(typeof requestId==='string'&&requestId){
      const key=route+'\0'+requestId;
      if(emittedProductRequests.has(key))return;
      emittedProductRequests.add(key);
      if(emittedProductRequests.size>2048)emittedProductRequests.delete(emittedProductRequests.values().next().value);
    }
    window.dispatchEvent(new CustomEvent('azit-product-event',{detail:event}));
   } catch { /* Measurement must never turn a successful action into a failure. */ }
  }
  function getDeviceId() {
    if (cachedDeviceId) return cachedDeviceId;
    try {
      const existing = localStorage.getItem('azit_device_id_v2');
      if (/^dev_[a-f0-9-]{36}$/.test(existing || '')) return cachedDeviceId = existing;
    } catch {}
    cachedDeviceId = 'dev_' + crypto.randomUUID();
    try { localStorage.setItem('azit_device_id_v2', cachedDeviceId); } catch {}
    return cachedDeviceId;
  }

  function captureAcquisition() {
    try {
      const search = window.location.search || '';
      const params = new URLSearchParams(search);
      const ref = typeof document !== 'undefined' ? (document.referrer || '') : '';
      let refHost = '';
      try {
        if (ref) refHost = new URL(ref).hostname;
      } catch {}

      const currentHost = typeof window !== 'undefined' ? (window.location.hostname || '') : '';
      const isInternal = !refHost || refHost === currentHost || refHost === 'azitchat.com' || refHost.endsWith('.azitchat.com');

      let source = params.get('utm_source');
      let medium = params.get('utm_medium');
      let campaign = params.get('utm_campaign');
      let content = params.get('utm_content');
      let term = params.get('utm_term');
      const fbclid = params.get('fbclid');
      const gclid = params.get('gclid');

      if (!source) {
        if (fbclid) {
          source = 'facebook';
          medium = medium || 'paid_social';
        } else if (gclid) {
          source = 'google';
          medium = medium || 'cpc';
        } else if (!isInternal && refHost) {
          if (/naver\.com$/i.test(refHost)) {
            source = 'naver';
            medium = /search/i.test(refHost) ? 'organic' : 'referral';
          } else if (/google\./i.test(refHost)) {
            source = 'google';
            medium = 'organic';
          } else if (/daum\.net$/i.test(refHost)) {
            source = 'daum';
            medium = /search/i.test(refHost) ? 'organic' : 'referral';
          } else if (/instagram\.com$/i.test(refHost)) {
            source = 'instagram';
            medium = 'social';
          } else if (/facebook\.com$|fb\.me$/i.test(refHost)) {
            source = 'facebook';
            medium = 'social';
          } else if (/youtube\.com$/i.test(refHost)) {
            source = 'youtube';
            medium = 'social';
          } else if (/tiktok\.com$/i.test(refHost)) {
            source = 'tiktok';
            medium = 'social';
          } else if (/threads\.net$/i.test(refHost)) {
            source = 'threads';
            medium = 'social';
          } else if (/twitter\.com$|x\.com$|t\.co$/i.test(refHost)) {
            source = 'twitter';
            medium = 'social';
          } else if (/kakao/i.test(refHost)) {
            source = 'kakao';
            medium = 'referral';
          } else {
            source = refHost;
            medium = 'referral';
          }
        }
      }

      const safeReferrer = value => {
        try { const u = new URL(value); return ['http:', 'https:'].includes(u.protocol) ? u.origin + '/' : null; } catch { return null; }
      };
      const safeLanding = value => {
        const paths = new Set(['/', '/guide', '/about', '/brand', '/support', '/privacy', '/terms', '/refund', '/products', '/verification', '/billing', '/safety', '/policies']);
        try { if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return null; const u = new URL(value, window.location.origin); return u.origin === window.location.origin && paths.has(u.pathname) ? u.pathname : null; } catch { return null; }
      };
      const currentAcq = {
        source: source || 'direct',
        medium: medium || (source && source !== 'direct' ? 'referral' : 'none'),
        campaign: campaign || null,
        content: content || null,
        term: term || null,
        referrer: safeReferrer(ref),
        landingPath: safeLanding(window.location.pathname || '/'),
        capturedAt: Date.now()
      };

      let stored = null;
      try {
        const storedStr = localStorage.getItem('azit_acquisition');
        if (storedStr) stored = JSON.parse(storedStr);
      } catch {}

      if (!stored || (stored.source === 'direct' && currentAcq.source !== 'direct')) {
        try { localStorage.setItem('azit_acquisition', JSON.stringify(currentAcq)); } catch {}
        return currentAcq;
      }
      delete stored.fbclid; delete stored.gclid;
      stored.referrer = safeReferrer(stored.referrer);
      stored.landingPath = safeLanding(stored.landingPath);
      try { localStorage.setItem('azit_acquisition', JSON.stringify(stored)); } catch {}
      return stored;
    } catch {
      return { source: 'direct', medium: 'none' };
    }
  }

  const ApiClient = {
    user: null,
    isHosted: () => hosted,
    isConnected: () => connected,
    getDeviceId: () => getDeviceId(),
    getAcquisition: () => captureAcquisition(),
    getHeaders() {
      const isTester = (typeof localStorage !== 'undefined' && localStorage.getItem('azit_tester') === '1') ||
        (typeof document !== 'undefined' && /(?:^|;\s*)azit_tester=1/.test(document.cookie || ''));
      const devId = getDeviceId();
      return {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(isTester ? { 'X-Azit-Tester': '1' } : {}),
        ...(devId && devId !== 'dev_unknown' ? { 'X-Device-Id': devId } : {})
      };
    },
    setToken(token) { const next=token||'';if(!sameSessionOwner(authToken,next))uncertainMatch=null;authToken=next; if (authToken) localStorage.setItem('seollem_auth_token', authToken); else localStorage.removeItem('seollem_auth_token'); },
    hasSession() {
      return Boolean(authToken || (typeof localStorage !== 'undefined' && localStorage.getItem('seollem_auth_token')));
    },
    async ensureSession() {
      if (authToken && this.user) return this.user;
      return this.initGuest();
    },
    async request(route, method = 'GET', body, options = {}, attempt = 0, expectedToken) {
      const publicCatalog = route === '/match/characters' || route.startsWith('/match/characters?');
      if (expectedToken === undefined) {
        if (!publicCatalog && !authToken && !route.startsWith('/auth/') && !route.startsWith('/health')) await this.initGuest();
        expectedToken = authToken;
      }
      if (!publicCatalog && !sameSessionOwner(expectedToken,authToken)) throw accountChangedError();
      // A stalled network request must not keep the matching UI disabled
      // indefinitely. Each retry gets a fresh signal and the same request ID.
      const matchDeadline = route==='/match/request'||route==='/match/eligibility'||route==='/match/characters'||route.startsWith('/match/characters?');
      // An abort does not establish whether an OTP was sent or consumed; the
      // UI handles those outcomes as uncertain without replaying the request.
      const otpDeadline=route==='/auth/send-otp'||route==='/auth/verify-otp';
      const bootstrapDeadline=route==='/auth/guest';
      const stateDeadline=route==='/account/state'||route.startsWith('/account/state?');
      const legalDeadline=route==='/legal/status'||route==='/legal/accept';
      const notificationDeadline=route==='/notifications'||route.startsWith('/notifications/');
      const roomDeleteDeadline=method==='DELETE'&&route.startsWith('/account/rooms/');
      const generationDeadline=['/chat/send','/chat/greeting','/chat/gift','/chat/general-continue'].includes(route);
      const timeoutMs=matchDeadline||notificationDeadline?10000:otpDeadline?20000:generationDeadline?60000:stateDeadline||legalDeadline||bootstrapDeadline||roomDeleteDeadline?15000:0;
      const requestOptions = timeoutMs&&!options.signal ? {...options,signal:AbortSignal.timeout(timeoutMs)} : options;
      let res, data;
      try {
        res = await fetch(`${API_BASE}${route}`, { method, headers: publicCatalog ? { Accept: 'application/json' } : this.getHeaders(),
          ...(publicCatalog ? { credentials: 'omit' } : {}),
          ...(body === undefined ? {} : { body: JSON.stringify(body) }), ...requestOptions });
        data = await res.json();
      } catch (networkErr) {
        if (!publicCatalog && !sameSessionOwner(expectedToken,authToken)) throw accountChangedError();
        // A timed-out generation may have committed. Let generatedRequest
        // consult the receipt immediately instead of replaying a POST.
        if(generationDeadline&&!options.signal&&['AbortError','TimeoutError'].includes(networkErr.name))throw networkErr;
        // 모바일망 일시적 순단(Failed to fetch) 발생 시 멱등한 주요 요청 자동 재시도
        const retryable = ['/chat/send', '/chat/greeting', '/chat/gift', '/chat/general-continue', '/account/state', '/match/eligibility', '/match/request'].includes(route) || method === 'GET';
        if (retryable && attempt < 2) {
          await new Promise(r => setTimeout(r, (attempt + 1) * 400));
          return this.request(route, method, body, options, attempt + 1, expectedToken);
        }
        if(matchDeadline&&!options.signal&&['AbortError','TimeoutError'].includes(networkErr.name))throw new Error('연결이 지연되고 있습니다. 잠시 후 다시 시도해주세요.');
        if(legalDeadline&&!options.signal&&['AbortError','TimeoutError'].includes(networkErr.name))throw new Error('연결이 지연되어 안내 확인 결과를 확인하지 못했습니다. 다시 시도해주세요.');
        throw networkErr;
      }
      if (!publicCatalog && !sameSessionOwner(expectedToken,authToken)) throw accountChangedError();
      if(!publicCatalog && data.error==='LEGAL_ACCEPTANCE_REQUIRED'&&!route.startsWith('/legal/')&&window.AzitLegal){await window.AzitLegal.ensure();return this.request(route,method,body,options,0,expectedToken);}
      if (!res.ok || data.success === false) {
        // 서버 일시 502/503/504 에러 발생 시 멱등한 주요 요청 자동 재시도
        // A definitive AI failure is already recorded by the server and did
        // not charge hearts. Replaying it would start a new paid provider call
        // without the customer choosing to retry. Keep retrying ambiguous
        // gateway/network failures, whose outcome may be unknown.
        const definitiveGenerationFailure = ['/chat/send','/chat/greeting','/chat/gift','/chat/general-continue'].includes(route) && ['AI_GENERATION_FAILED','CHARACTER_UNDER_REVIEW'].includes(data.error);
        const retryableStatus = res.status >= 502 && res.status <= 504 && !definitiveGenerationFailure;
        const retryableRoute = ['/chat/send', '/chat/greeting', '/chat/gift', '/chat/general-continue', '/account/state', '/match/request'].includes(route) || method === 'GET';
        if (retryableStatus && retryableRoute && attempt < 2) {
          await new Promise(r => setTimeout(r, (attempt + 1) * 500));
          return this.request(route, method, body, options, attempt + 1, expectedToken);
        }
        const error = new Error(data.message || data.error || '서버 요청에 실패했습니다.');
        error.status = res.status;
        error.code = data.error;
        error.data = data;
        throw error;
      }
      if (method === 'POST') {
        emitProductEvent(route,data,body);
      }
      return data;
    },
    async recordVisit() {
      try {
        const deviceId = getDeviceId();
        const acquisition = captureAcquisition();
        await fetch(`${API_BASE}/auth/visit`, {
          method: 'POST',
          headers: this.getHeaders(),
          body: JSON.stringify({ deviceId, acquisition }),
          keepalive: true
        });
      } catch {}
    },
    async checkBackendHealth() {
      try {
        const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(5000) });
        if (!res.ok) return false;
        return this.connectSession();
      } catch { connected = false; return false; }
    },
    async connectSession() {
      this.recordVisit().catch(() => {});
      try {
        // Bootstrap validates the backend and restores the session in one request.
        this.user = await this.initGuest();
        connected = true;
        return true;
      } catch { connected = false; return false; }
    },
    async initGuest() {
      if (guestInit) return guestInit;
      const initialize=async()=>{
        // Another tab may have established a session while this tab was starting.
        authToken=localStorage.getItem('seollem_auth_token')||authToken;
        const isTester = (typeof localStorage !== 'undefined' && localStorage.getItem('azit_tester') === '1') ||
          (typeof document !== 'undefined' && /(?:^|;\s*)azit_tester=1/.test(document.cookie || ''));
        const deviceId = getDeviceId();
        const acquisition = captureAcquisition();
        const previousToken=authToken;
        const audience=new URLSearchParams(window.location.search||'').get('audience');
        const matchAudience=audience==='women'?'women':'men';
        const data=await this.request('/auth/guest','POST',{ isTester, deviceId, acquisition, matchAudience });
        if(previousToken&&data.restored===false)try{sessionStorage.setItem('azit_account_unrestored','1');}catch{}
        if(data.user?.phone)try{sessionStorage.removeItem('azit_account_unrestored');}catch{}
        this.setToken(data.token);this.user=data.user;return data.user;
      };
      // A suspended tab can hold the lock. Abort only the wait, not the
      // protected operation, and never bypass the lock to create a guest.
      guestInit=(navigator.locks?navigator.locks.request('azit-session-bootstrap',{signal:AbortSignal.timeout(20000)},initialize):initialize());
      try{return await guestInit;}finally{guestInit=null;}
    },
    async loadRoomMessages(characterId,before='') { return this.request('/account/rooms/'+encodeURIComponent(characterId)+'/messages'+(before?'?before='+encodeURIComponent(before):'')); },
    async getHeartWallet() { return this.request('/account/hearts'); },
    async loadCharacters(){
      const data=await this.request('/match/characters'+(catalogVersion?'?version='+encodeURIComponent(catalogVersion):''));
      if(!data.unchanged){catalogVersion=data.version||'';window.dispatchEvent(new CustomEvent('azit-character-catalog',{detail:data.characters}));}
      return data;
    },
    async loadConversationUpdates(after=0,room='') { return this.request('/account/sync?compact=1&after='+encodeURIComponent(after)+'&room='+encodeURIComponent(room),'GET',undefined,{signal:AbortSignal.timeout(10000)}); },
    async loadState() {
      if (!authToken && !this.hasSession()) {
        return {
          user: this.user || { id: null, hearts: 50, isVipUnlimited: false, phone: null },
          savedRooms: {},
          metCharIds: [],
          matchFilter: { ages: [], traits: [], regions: [] }
        };
      }
      const data = await this.request('/account/state?compact=1');
      this.user = data.user;
      accountFingerprint = accountSignature(data);
      roomFingerprints = new Map(Object.entries(data.savedRooms || {}).map(([id, room]) => [id, JSON.stringify({ ...room, messages: (room.messages || []).slice(-45) })]));
      return data;
    },
    saveState(payload) {
      if (!connected || paused) return;
      const rooms = {};
      for (const [id, room] of Object.entries(payload.savedRooms || {})) {
        if(room.summaryOnly)continue;
        const trimmed = { ...room, messages: (room.messages || []).slice(-45) };
        const serialized = JSON.stringify(trimmed);
        if (roomFingerprints.get(id) !== serialized) rooms[id] = trimmed;
      }
      if(!Object.keys(rooms).length&&!pending&&accountSignature(payload)===accountFingerprint)return;
      pending = { savedRooms: { ...(pending?.savedRooms || {}), ...rooms }, metCharIds: payload.metCharIds,
        matchFilter: payload.matchFilter, prevCharId: payload.prevCharId };
      clearTimeout(timer);
      timer = setTimeout(() => this.flushState().catch(() => {}), 350);
    },
    async flushState() {
      clearTimeout(timer);
      if (pending && !paused) {
        // Consume the latest merged snapshot only after the previous save settles.
        // Otherwise an earlier failed request can requeue stale state behind a newer save.
        const token = authToken;
        const task = saving.catch(() => {}).then(async () => {
          if (!pending || paused || !sameSessionOwner(token,authToken)) return;
          if (!token && !this.hasSession()) {
            const hasActualRooms = Object.values(pending.savedRooms || {}).some(r => (r.messages || []).length > 0);
            if (!hasActualRooms) { pending = null; return; }
          }
          const body = pending;
          pending = null;
          try {
            const data = await this.request('/account/state', 'PUT', body, {
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, keepalive: JSON.stringify(body).length < 50000
            });
            for (const [id, room] of Object.entries(body.savedRooms)) roomFingerprints.set(id, JSON.stringify(room));
            for(const id of data.deletedRoomIds||[]){roomFingerprints.delete(id);if(pending?.savedRooms)delete pending.savedRooms[id];}
            if(data.deletedRoomIds?.length&&sameSessionOwner(token,authToken))window.dispatchEvent(new CustomEvent('azit-rooms-removed',{detail:data.deletedRoomIds}));
            accountFingerprint = accountSignature(body);
            return data;
          } catch (error) {
            if (sameSessionOwner(token,authToken)) pending = { ...body, ...pending, savedRooms: { ...body.savedRooms, ...pending?.savedRooms } };
            window.dispatchEvent(new CustomEvent('seollem-sync-error'));
            throw error;
          }
        });
        saving = task;
      }
      return saving;
    },
    pauseSync() { paused = true; clearTimeout(timer); pending = null; },
    resumeSync() { paused = false; },
    async sendOtp(phone) { return this.request('/auth/send-otp', 'POST', { phone }); },
    async verifyOtp(phone, code, challengeId) {
      const data = await this.request('/auth/verify-otp', 'POST', { phone, code, challengeId });
      this.setToken(data.token);
      this.user = data.user;
      return data;
    },
    async generatedRequest(route, body) {
      const token=authToken;
      try { return await this.request(route,'POST',body); }
      catch (original) {
        // Losing the HTTP response does not mean the server failed the turn.
        if(['AI_GENERATION_FAILED','CHARACTER_UNDER_REVIEW'].includes(original.code))throw original;
        if(original.status&&original.code!=='GENERATION_PENDING'&&original.status<500)throw original;
        const deadline=Date.now()+60000;
        for(let attempt=0;attempt<40;attempt++){
          if(!sameSessionOwner(token,authToken))throw original;
          // Mobile Chrome can suspend timers/network while in the background.
          if(document.visibilityState==='hidden')await new Promise(resolve=>{
            const resume=()=>{if(document.visibilityState!=='hidden'){document.removeEventListener('visibilitychange',resume);resolve();}};
            document.addEventListener('visibilitychange',resume);resume();
          });
          let receipt;
          try{receipt=await this.request('/chat/requests/'+encodeURIComponent(body.messageId)+'?characterId='+encodeURIComponent(body.characterId),'GET',undefined,{signal:AbortSignal.timeout(10000)});}catch{}
          if(!sameSessionOwner(token,authToken))throw original;
          if(receipt?.state==='completed'){emitProductEvent(route,receipt.result,body);return receipt.result;}
          if(receipt?.state==='failed'){
            const error=new Error(receipt.failure.message||'답변을 생성하지 못했습니다.');error.code=receipt.failure.error;error.status=503;error.data=receipt.failure;throw error;
          }
          if(receipt?.state==='interrupted'||receipt?.state==='unknown'||Date.now()>=deadline)break;
          await new Promise(resolve=>setTimeout(resolve,1500));
        }
        const error=new Error('연결이 잠시 끊겨 전송 상태를 확인 중입니다. 돌아오면 자동으로 동기화됩니다.');
        error.code='DELIVERY_UNCONFIRMED';throw error;
      }
    },
    async continueGeneral(characterId, sourceRequestId) {
      const token=authToken;await this.flushState();if(!sameSessionOwner(token,authToken))throw accountChangedError();
      const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(characterId+'|'+sourceRequestId));
      const messageId='redirect_'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
      return this.generatedRequest('/chat/general-continue',{characterId,sourceRequestId,messageId});
    },
    async sendMessage(characterId, message, chatHistory, affection, messageId, messages) {
      const token=authToken;await this.flushState();if(!sameSessionOwner(token,authToken))throw accountChangedError();
      return this.generatedRequest('/chat/send', { characterId, message, chatHistory, affection, messageId, ...(messages?{messages}:{}) });
    },
    async getMatchEligibility() { return this.request('/match/eligibility'); },
    async requestMatch(filters, characterId, options={}) {
      if(!authToken)await this.initGuest();
      if(uncertainMatch&&!sameSessionOwner(uncertainMatch.token,authToken))uncertainMatch=null;
      const payload=JSON.parse(JSON.stringify({filters,characterId,...options})),fingerprint=JSON.stringify(payload);
      if(uncertainMatch&&Date.now()-uncertainMatch.createdAt>=23*60*60*1000){const e=new Error('이전 매칭 확인 시간이 지났습니다. 새로고침한 뒤 대화 목록을 확인해주세요.');e.code='MATCH_UNCONFIRMED';throw e;}
      if(uncertainMatch&&uncertainMatch.fingerprint!==fingerprint){const e=new Error('이전 매칭 결과를 확인해야 합니다. 처음 선택한 조건으로 다시 시도해주세요.');e.code='MATCH_UNCONFIRMED';throw e;}
      if(!uncertainMatch)uncertainMatch={token:authToken,fingerprint,createdAt:Date.now(),body:{...payload,requestId:'m_'+crypto.randomUUID()}};
      const attempt=uncertainMatch;
      try{const result=await this.request('/match/request','POST',attempt.body);if(uncertainMatch===attempt)uncertainMatch=null;return result;}
      catch(error){
        if(uncertainMatch===attempt){
          if(!sameSessionOwner(attempt.token,authToken)||(error.status&&error.status<500&&![408,429].includes(error.status)))uncertainMatch=null;
          else{const e=new Error('연결이 불안정해 매칭 결과를 확인하지 못했습니다. 같은 조건으로 다시 시도해주세요.');e.code='MATCH_UNCONFIRMED';throw e;}
        }
        throw error;
      }
    },
    async idleFollowUp(characterId,userMessageId,lastReplyId) { const token=authToken;await this.flushState();if(!sameSessionOwner(token,authToken))throw accountChangedError();return this.request('/chat/idle-followup','POST',{characterId,userMessageId,lastReplyId}); },
    async sendGreeting(characterId, messageId) { const token=authToken;await this.flushState();if(!sameSessionOwner(token,authToken))throw accountChangedError();return this.generatedRequest('/chat/greeting', { characterId, messageId }); },
    async sendGift(characterId, giftKey, customMsg, messageId) { const token=authToken;await this.flushState();if(!sameSessionOwner(token,authToken))throw accountChangedError();return this.generatedRequest('/chat/gift', { characterId, giftKey, customMsg, messageId }); },
    async unlockMedia(mediaId) { return this.request('/media/unlock', 'POST', { mediaId }); },
    async recall(characterId) { return this.request('/match/recall-previous', 'POST', { characterId }); },
    async removeRoom(id) {
      const token=authToken;
      await this.flushState();
      if(!sameSessionOwner(token,authToken))throw accountChangedError();
      await this.request(`/account/rooms/${encodeURIComponent(id)}`, 'DELETE');
      roomFingerprints.delete(id);
    },
    async logout() {
      window.AzitWellbeing?.resetAccount();
      await this.flushState();
      if(window.AzitNotifications)await window.AzitNotifications.logout();
      await this.request('/auth/logout','POST',{});
      this.pauseSync();
      this.setToken('');
      this.user = null;
      connected = false;
    }
  };
  function tokenOwner(token) {
    if (!token) return null;
    try {
      const payload=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
      const data=JSON.parse(atob(payload.padEnd(Math.ceil(payload.length/4)*4,'=')));
      return typeof data.userId==='string'&&data.userId ? data.userId : null;
    } catch { return null; }
  }
  window.addEventListener('storage', event => {
    if (event.key !== 'seollem_auth_token' || (event.storageArea && event.storageArea !== localStorage)) return;
    const next=event.newValue||'';
    if (next===authToken) return;
    const previousOwner=tokenOwner(authToken),nextOwner=tokenOwner(next);
    if (previousOwner && nextOwner && previousOwner===nextOwner) { authToken=next; return; }
    // A different account (or logout) invalidates displayed private data and
    // outstanding work in this tab. Never transfer queued state between users.
    authToken=next;paused=true;pending=null;uncertainMatch=null;connected=false;ApiClient.user=null;
    window.location.reload();
  });
  window.addEventListener('pagehide', () => { ApiClient.flushState().catch(() => {}); });
  window.ApiClient = ApiClient;
})(window);
