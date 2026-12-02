const path = require('path');
const fs = require('fs');
const https = require('https');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

// ============================================================================
// 1. Pre-app.js Environment Overrides (MUST execute before requiring app.js)
// ============================================================================
process.env.NODE_ENV = 'test';
process.env.HOTELBEDS_ENV = 'test';
process.env.HOTELBEDS_API_KEY = 'qa_hb_api_key_secret';
process.env.HOTELBEDS_SECRET = 'qa_hb_secret_value';
process.env.HOTELBEDS_BASE_URL = 'https://api-mtls.test.hotelbeds.com';
process.env.HOTELBEDS_CONTENT_URL = 'https://api.test.hotelbeds.com/hotel-content-api/1.0';
process.env.ACTIVITIES_API_KEY = 'qa-act-key';
process.env.ACTIVITIES_SECRET = 'qa-act-secret';
process.env.TRANSFERS_API_KEY = 'qa-trf-key';
process.env.TRANSFERS_SECRET = 'qa-trf-secret';
process.env.GEOCODING_API_KEY = 'qa-geo-key';
process.env.JWT_SECRET = 'qa-jwt-secret-key';
process.env.JWT_EXPIRES_IN = '1h';
process.env.SITE_ACCESS_ENABLED = 'true';
process.env.SITE_ACCESS_SECRET = 'qa-site-secret-key';
process.env.SITE_ACCESS_PASSCODE = 'qa-passcode-99';
process.env.ENABLE_FILE_LOGGING = 'false';
process.env.DB_CONNECT = 'mongodb://127.0.0.1:27017/qa_noop';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.CORS_ORIGINS = 'https://app.telitrip.test,http://localhost:5173';
process.env.GOOGLE_CLIENT_ID = 'qa-google-client-id.apps.googleusercontent.com';
process.env.HBL_WEBHOOK_SECRET = 'qa-hbl-webhook-secret';
process.env.HBLPAY_USER_ID = 'qa_hbl_user';
process.env.HBLPAY_PASSWORD = 'qa_hbl_password_secret';
process.env.HBL_SANDBOX_API_URL = 'https://testpaymentapi.hbl.com/hblpay/api/checkout';
process.env.HBL_SANDBOX_REDIRECT_URL = 'https://testpaymentapi.hbl.com/hblpay/site/index.html#/checkout?data=';
delete process.env.HBL_PUBLIC_KEY_PEM;
delete process.env.MERCHANT_PRIVATE_KEY_PEM;

const testRsaKeyPair = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function setTestHblRsaKeys(enabled = true) {
  if (enabled) {
    process.env.HBL_PUBLIC_KEY_PEM = testRsaKeyPair.publicKey;
    process.env.MERCHANT_PRIVATE_KEY_PEM = testRsaKeyPair.privateKey;
  } else {
    delete process.env.HBL_PUBLIC_KEY_PEM;
    delete process.env.MERCHANT_PRIVATE_KEY_PEM;
  }
}

const backendRoot = path.resolve(__dirname, '../../..');
const rel = (p) => path.join(backendRoot, p);

// ============================================================================
// 2. Mongoose Connection State (keep 0 during app.js import; set 1 after boot)
// ============================================================================
// NOTE: Setting readyState=1 before require('app') causes mongoose.model() in
// services/hotelSync.service.js:35 to call NativeCollection.onOpen() without a
// real MongoDB connection. We register HotelContent on mongoose.models and
// define readyState=1 right after require('app') (see Section 7).

// ============================================================================
// 3. Outbound HTTP Client Mocks (All 5 mechanisms)
// ============================================================================
function makeFetchResponse(status = 200, body = {}, headers = {}) {
  const normalizedHeaders = {};
  Object.entries(headers || {}).forEach(([k, v]) => {
    normalizedHeaders[String(k).toLowerCase()] = v;
  });
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    headers: {
      get: (k) => normalizedHeaders[String(k).toLowerCase()] ?? null,
    },
    json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

const nodeFetchMock = jest.fn(async () => makeFetchResponse(200, {}));
nodeFetchMock.default = nodeFetchMock;

const globalFetchMock = jest.fn(async () => makeFetchResponse(200, {}));
global.fetch = globalFetchMock;

const mockAxiosInstance = {
  get: jest.fn(async () => ({ data: {} })),
  post: jest.fn(async () => ({ data: {} })),
  put: jest.fn(async () => ({ data: {} })),
  delete: jest.fn(async () => ({ data: {} })),
  request: jest.fn(async () => ({ data: {} })),
  interceptors: {
    request: { use: jest.fn() },
    response: { use: jest.fn() },
  },
};

const axiosMock = {
  create: jest.fn(() => mockAxiosInstance),
  get: mockAxiosInstance.get,
  post: mockAxiosInstance.post,
  put: mockAxiosInstance.put,
  delete: mockAxiosInstance.delete,
};

const httpsGetSpy = jest.spyOn(https, 'get').mockImplementation((url, opts, cb) => {
  const callback = typeof opts === 'function' ? opts : cb;
  const req = new EventEmitter();
  req.setTimeout = jest.fn();
  req.destroy = jest.fn();
  req.end = jest.fn();

  process.nextTick(() => {
    const res = new EventEmitter();
    res.statusCode = 200;
    if (typeof callback === 'function') callback(res);
    const payload = JSON.stringify({
      rates: { PKR: 276.69, AED: 3.67, EUR: 0.893, GBP: 0.746, USD: 1 },
    });
    res.emit('data', payload);
    res.emit('end');
  });

  return req;
});

// ============================================================================
// 4. Infrastructure & Boundary Mocks
// ============================================================================
const connectToDbMock = jest.fn(async () => {});
const sendMailMock = jest.fn(async () => ({
  messageId: '<qa-mock-msg-id>',
  accepted: ['qa@test.com'],
}));
const nodemailerMock = {
  createTransport: jest.fn(() => ({
    sendMail: sendMailMock,
    verify: jest.fn(async () => true),
  })),
};
const bullQueueMock = {
  process: jest.fn(),
  add: jest.fn(async () => ({ id: 'qa-job-1' })),
  on: jest.fn(),
  close: jest.fn(async () => {}),
};
const bullMock = jest.fn(() => bullQueueMock);

jest.doMock('dotenv', () => ({ config: jest.fn(() => ({ parsed: {} })) }));
jest.doMock(rel('db/db'), () => connectToDbMock);
jest.doMock(rel('config/mtls.config'), () => ({
  getMTLSAgent: jest.fn(() => null),
}));
jest.doMock('nodemailer', () => nodemailerMock);
jest.doMock('bull', () => bullMock);
jest.doMock('node-fetch', () => nodeFetchMock);
jest.doMock('axios', () => axiosMock);
jest.doMock(rel('middlewares/upload.middleware'), () => {
  const passThrough = () => (req, res, next) => next();
  return {
    single: passThrough,
    array: passThrough,
    fields: passThrough,
    any: passThrough,
    none: passThrough,
    handleUploadError: (err, req, res, next) => next(err),
  };
});

// ============================================================================
// 5. Stateful, Spyable, Chainable Mongoose Model Factory
// ============================================================================
function getByPath(obj, dotPath) {
  if (!obj || typeof dotPath !== 'string') return undefined;
  const parts = dotPath.split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur == null) return undefined;
    cur = cur[p];
  }
  return cur;
}

function setByPath(obj, dotPath, value) {
  const parts = dotPath.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (cur[k] == null || typeof cur[k] !== 'object') {
      cur[k] = {};
    }
    cur = cur[k];
  }
  cur[parts[parts.length - 1]] = value;
}

function normalizeComparable(v) {
  if (v instanceof mongoose.Types.ObjectId) return v.toString();
  if (v && typeof v === 'object' && v._bsontype === 'ObjectId') return String(v);
  if (v && typeof v === 'object' && v._id && typeof v.toString === 'function' && v.constructor?.name === 'ObjectId') {
    return v.toString();
  }
  return v;
}

function matchesCondition(actual, cond) {
  const normActual = normalizeComparable(actual);
  if (cond && typeof cond === 'object' && !(cond instanceof Date) && !(cond instanceof RegExp) && !(cond instanceof mongoose.Types.ObjectId)) {
    const keys = Object.keys(cond);
    const hasOperator = keys.some((k) => k.startsWith('$'));
    if (hasOperator) {
      if ('$in' in cond) {
        const arr = (cond.$in || []).map(normalizeComparable);
        if (Array.isArray(normActual)) {
          if (!normActual.some((x) => arr.includes(normalizeComparable(x)))) return false;
        } else if (!arr.includes(normActual)) {
          return false;
        }
      }
      if ('$nin' in cond) {
        const arr = (cond.$nin || []).map(normalizeComparable);
        if (arr.includes(normActual)) return false;
      }
      if ('$ne' in cond) {
        if (normActual === normalizeComparable(cond.$ne)) return false;
      }
      if ('$gt' in cond) {
        if (!(actual > cond.$gt)) return false;
      }
      if ('$gte' in cond) {
        if (!(actual >= cond.$gte)) return false;
      }
      if ('$lt' in cond) {
        if (!(actual < cond.$lt)) return false;
      }
      if ('$lte' in cond) {
        if (!(actual <= cond.$lte)) return false;
      }
      if ('$exists' in cond) {
        const exists = actual !== undefined;
        if (Boolean(cond.$exists) !== exists) return false;
      }
      if ('$regex' in cond) {
        const re = cond.$regex instanceof RegExp
          ? cond.$regex
          : new RegExp(cond.$regex, cond.$options || '');
        if (!re.test(String(actual ?? ''))) return false;
      }
      return true;
    }
  }

  if (cond instanceof RegExp) {
    return cond.test(String(actual ?? ''));
  }

  const normCond = normalizeComparable(cond);
  if (normActual instanceof Date && normCond instanceof Date) {
    return normActual.getTime() === normCond.getTime();
  }
  // Support matching populated sub-objects by _id
  if (normActual && typeof normActual === 'object' && normActual._id && (typeof normCond === 'string' || cond instanceof mongoose.Types.ObjectId)) {
    return String(normActual._id) === String(normCond);
  }
  return normActual === normCond;
}

function matchesFilter(doc, filter) {
  if (!filter || Object.keys(filter).length === 0) return true;
  for (const [key, val] of Object.entries(filter)) {
    if (key === '$or') {
      if (!Array.isArray(val) || !val.some((sub) => matchesFilter(doc, sub))) {
        return false;
      }
    } else if (key === '$and') {
      if (!Array.isArray(val) || !val.every((sub) => matchesFilter(doc, sub))) {
        return false;
      }
    } else {
      const actual = getByPath(doc, key);
      if (!matchesCondition(actual, val)) return false;
    }
  }
  return true;
}

function applyUpdatePatch(doc, update = {}) {
  if (!update || typeof update !== 'object') return doc;
  const setObj = update.$set ? { ...update.$set } : {};
  const directObj = {};
  for (const [k, v] of Object.entries(update)) {
    if (!k.startsWith('$')) {
      directObj[k] = v;
    }
  }
  const combined = { ...directObj, ...setObj };
  for (const [k, v] of Object.entries(combined)) {
    if (k.includes('.')) {
      setByPath(doc, k, v);
    } else {
      doc[k] = v;
    }
  }
  if (update.$inc && typeof update.$inc === 'object') {
    for (const [k, v] of Object.entries(update.$inc)) {
      const cur = Number(getByPath(doc, k) || 0);
      setByPath(doc, k, cur + Number(v));
    }
  }
  doc.updatedAt = new Date();
  return doc;
}

const modelRegistry = {};

function createChainableQuery(execFn) {
  const state = {
    selectSpec: null,
    sortSpec: null,
    skipCount: 0,
    limitCount: null,
    populates: [],
    isLean: false,
  };

  async function resolveResult() {
    let res = await execFn();
    if (!res) return res;

    const applyPopulate = (doc) => {
      if (!doc || typeof doc !== 'object') return doc;
      if (state.populates.length === 0) return doc;
      const cloned = typeof doc.toObject === 'function' ? { ...doc.toObject() } : { ...doc };
      for (const pop of state.populates) {
        const field = typeof pop === 'string' ? pop : pop?.path;
        if (!field) continue;
        const val = cloned[field];
        if (val && (typeof val === 'string' || val instanceof mongoose.Types.ObjectId)) {
          const targetId = String(val);
          // Search user or booking stores when populating known refs
          const candidateStores = [
            modelRegistry.User?._store,
            modelRegistry.Booking?._store,
            modelRegistry.Hotel?._store,
          ].filter(Boolean);
          for (const st of candidateStores) {
            const found = st.find((item) => String(item._id) === targetId);
            if (found) {
              cloned[field] = typeof found.toObject === 'function' ? found.toObject() : { ...found };
              break;
            }
          }
        }
      }
      return cloned;
    };

    const applySelect = (doc) => {
      if (!doc || typeof doc !== 'object' || !state.selectSpec || typeof state.selectSpec !== 'string') return doc;
      const tokens = state.selectSpec.trim().split(/\s+/).filter(Boolean);
      const excludes = tokens.filter((t) => t.startsWith('-')).map((t) => t.slice(1));
      if (excludes.length === 0) return doc;
      const copy = typeof doc.toObject === 'function' ? { ...doc.toObject() } : { ...doc };
      for (const f of excludes) {
        delete copy[f];
      }
      return copy;
    };

    if (Array.isArray(res)) {
      let arr = [...res];
      if (state.sortSpec && typeof state.sortSpec === 'object') {
        const entries = Object.entries(state.sortSpec);
        arr.sort((a, b) => {
          for (const [k, dir] of entries) {
            const av = getByPath(a, k);
            const bv = getByPath(b, k);
            if (av === bv) continue;
            const order = dir === -1 || dir === 'desc' ? -1 : 1;
            return (av > bv ? 1 : -1) * order;
          }
          return 0;
        });
      }
      if (state.skipCount > 0) arr = arr.slice(state.skipCount);
      if (state.limitCount != null) arr = arr.slice(0, state.limitCount);
      arr = arr.map(applyPopulate);
      if (state.isLean) {
        arr = arr.map((d) => (typeof d.toObject === 'function' ? d.toObject() : { ...d }));
      }
      arr = arr.map(applySelect);
      return arr;
    }

    res = applyPopulate(res);
    if (state.isLean && typeof res.toObject === 'function') {
      res = res.toObject();
    }
    res = applySelect(res);
    return res;
  }

  const query = {
    select: jest.fn((spec) => {
      state.selectSpec = spec;
      return query;
    }),
    sort: jest.fn((spec) => {
      state.sortSpec = spec;
      return query;
    }),
    skip: jest.fn((n) => {
      state.skipCount = Number(n) || 0;
      return query;
    }),
    limit: jest.fn((n) => {
      state.limitCount = Number(n);
      return query;
    }),
    populate: jest.fn((spec) => {
      state.populates.push(spec);
      return query;
    }),
    lean: jest.fn(() => {
      state.isLean = true;
      return query;
    }),
    where: jest.fn(() => query),
    exec: jest.fn(() => resolveResult()),
    then: (onFulfilled, onRejected) => resolveResult().then(onFulfilled, onRejected),
    catch: (onRejected) => resolveResult().catch(onRejected),
  };
  return query;
}

function createMockModel(name, { defaultsFn = null, attachBehavior = null } = {}) {
  const store = [];

  function attachInstanceMethods(instance) {
    if (!instance._id) {
      instance._id = new mongoose.Types.ObjectId().toString();
    }
    if (!instance.createdAt) instance.createdAt = new Date();
    if (!instance.updatedAt) instance.updatedAt = new Date();

    if (typeof instance.save !== 'function') {
      instance.save = jest.fn(async function () {
        this.updatedAt = new Date();
        const idx = store.findIndex((d) => String(d._id) === String(this._id));
        if (idx >= 0) {
          store[idx] = this;
        } else {
          store.push(this);
        }
        return this;
      });
    }
    if (typeof instance.updateOne !== 'function') {
      instance.updateOne = jest.fn(async function (patch) {
        applyUpdatePatch(this, patch);
        const idx = store.findIndex((d) => String(d._id) === String(this._id));
        if (idx >= 0) store[idx] = this;
        return { acknowledged: true, modifiedCount: 1 };
      });
    }
    if (typeof instance.populate !== 'function') {
      instance.populate = jest.fn(async function () {
        return this;
      });
    }
    if (typeof instance.toObject !== 'function') {
      instance.toObject = jest.fn(function () {
        const clone = { ...this };
        delete clone.save;
        delete clone.updateOne;
        delete clone.populate;
        delete clone.toObject;
        delete clone.toJSON;
        delete clone.generateAuthToken;
        delete clone.comparePassword;
        delete clone.isPasswordChangedAfter;
        delete clone.generatePasswordResetToken;
        delete clone.cancelBooking;
        return clone;
      });
    }
    if (typeof instance.toJSON !== 'function') {
      instance.toJSON = jest.fn(function () {
        const clone = this.toObject();
        if (name === 'User') delete clone.password;
        return clone;
      });
    }

    if (attachBehavior) {
      attachBehavior(instance);
    }
    return instance;
  }

  const ModelMock = jest.fn(function (data = {}) {
    const defaults = defaultsFn ? defaultsFn(data) : {};
    const instance = {
      ...defaults,
      ...data,
    };
    return attachInstanceMethods(instance);
  });

  function installDefaultStatics() {
    ModelMock.find.mockImplementation((filter = {}) =>
      createChainableQuery(async () => store.filter((doc) => matchesFilter(doc, filter)))
    );
    ModelMock.findOne.mockImplementation((filter = {}) =>
      createChainableQuery(async () => store.find((doc) => matchesFilter(doc, filter)) || null)
    );
    ModelMock.findById.mockImplementation((id) =>
      createChainableQuery(async () => store.find((doc) => String(doc._id) === String(id)) || null)
    );
    ModelMock.findByIdAndUpdate.mockImplementation((id, update) =>
      createChainableQuery(async () => {
        const doc = store.find((d) => String(d._id) === String(id));
        if (!doc) return null;
        applyUpdatePatch(doc, update);
        return doc;
      })
    );
    ModelMock.findByIdAndDelete.mockImplementation((id) =>
      createChainableQuery(async () => {
        const idx = store.findIndex((d) => String(d._id) === String(id));
        if (idx < 0) return null;
        const [removed] = store.splice(idx, 1);
        return removed;
      })
    );
    ModelMock.findOneAndUpdate.mockImplementation((filter, update) =>
      createChainableQuery(async () => {
        const doc = store.find((d) => matchesFilter(d, filter));
        if (!doc) return null;
        applyUpdatePatch(doc, update);
        return doc;
      })
    );
    ModelMock.findOneAndDelete.mockImplementation((filter) =>
      createChainableQuery(async () => {
        const idx = store.findIndex((d) => matchesFilter(d, filter));
        if (idx < 0) return null;
        const [removed] = store.splice(idx, 1);
        return removed;
      })
    );
    ModelMock.create.mockImplementation(async (doc) => {
      if (Array.isArray(doc)) {
        const created = [];
        for (const item of doc) {
          const inst = new ModelMock(item);
          await inst.save();
          created.push(inst);
        }
        return created;
      }
      const inst = new ModelMock(doc);
      await inst.save();
      return inst;
    });
    ModelMock.insertMany.mockImplementation(async (docs = []) => {
      const created = [];
      for (const item of docs) {
        const inst = new ModelMock(item);
        await inst.save();
        created.push(inst);
      }
      return created;
    });
    ModelMock.countDocuments.mockImplementation(async (filter = {}) =>
      store.filter((doc) => matchesFilter(doc, filter)).length
    );
    ModelMock.deleteMany.mockImplementation(async (filter = {}) => {
      let deleted = 0;
      for (let i = store.length - 1; i >= 0; i--) {
        if (matchesFilter(store[i], filter)) {
          store.splice(i, 1);
          deleted += 1;
        }
      }
      return { acknowledged: true, deletedCount: deleted };
    });
    ModelMock.updateMany.mockImplementation(async (filter = {}, update = {}) => {
      let modified = 0;
      store.forEach((doc) => {
        if (matchesFilter(doc, filter)) {
          applyUpdatePatch(doc, update);
          modified += 1;
        }
      });
      return { acknowledged: true, modifiedCount: modified };
    });
    ModelMock.updateOne.mockImplementation(async (filter = {}, update = {}) => {
      const doc = store.find((d) => matchesFilter(d, filter));
      if (!doc) return { acknowledged: true, modifiedCount: 0 };
      applyUpdatePatch(doc, update);
      return { acknowledged: true, modifiedCount: 1 };
    });
    ModelMock.aggregate.mockImplementation(async () => []);
    ModelMock.paginate.mockImplementation(async (filter = {}, opts = {}) => {
      const matched = store.filter((doc) => matchesFilter(doc, filter));
      const page = Number(opts.page) || 1;
      const limit = Number(opts.limit) || 10;
      const docs = matched.slice((page - 1) * limit, page * limit);
      return {
        docs,
        totalDocs: matched.length,
        limit,
        page,
        totalPages: Math.ceil(matched.length / limit) || 1,
      };
    });
  }

  ModelMock.find = jest.fn();
  ModelMock.findOne = jest.fn();
  ModelMock.findById = jest.fn();
  ModelMock.findByIdAndUpdate = jest.fn();
  ModelMock.findByIdAndDelete = jest.fn();
  ModelMock.findOneAndUpdate = jest.fn();
  ModelMock.findOneAndDelete = jest.fn();
  ModelMock.create = jest.fn();
  ModelMock.insertMany = jest.fn();
  ModelMock.countDocuments = jest.fn();
  ModelMock.deleteMany = jest.fn();
  ModelMock.updateMany = jest.fn();
  ModelMock.updateOne = jest.fn();
  ModelMock.aggregate = jest.fn();
  ModelMock.paginate = jest.fn();

  installDefaultStatics();

  ModelMock._store = store;
  ModelMock._reset = () => {
    store.length = 0;
    ModelMock.mockClear();
    Object.keys(ModelMock).forEach((k) => {
      if (typeof ModelMock[k]?.mockReset === 'function') {
        ModelMock[k].mockReset();
      }
    });
    installDefaultStatics();
  };

  modelRegistry[name] = ModelMock;
  return ModelMock;
}

// Create all 25 Mongoose models
const User = createMockModel('User', {
  defaultsFn: () => ({
    role: 'user',
    status: 'active',
    isDeleted: false,
    fullname: { firstname: 'Test', lastname: 'User' },
  }),
  attachBehavior: (u) => {
    u.generateAuthToken = jest.fn(() =>
      jwt.sign({ _id: u._id, role: u.role }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || '1h',
      })
    );
    u.comparePassword = jest.fn(async (candidate) => {
      if (!u.password) return false;
      if (String(u.password).startsWith('$2')) {
        return bcrypt.compare(candidate, u.password);
      }
      return candidate === u.password;
    });
    u.isPasswordChangedAfter = jest.fn((jwtIat) => {
      if (u.passwordChangedAt) {
        const changedTs = parseInt(new Date(u.passwordChangedAt).getTime() / 1000, 10);
        return jwtIat < changedTs;
      }
      return false;
    });
    u.generatePasswordResetToken = jest.fn(() => {
      const raw = crypto.randomBytes(32).toString('hex');
      u.passwordResetToken = crypto.createHash('sha256').update(raw).digest('hex');
      u.passwordResetExpires = Date.now() + 10 * 60 * 1000;
      return raw;
    });
  },
});
User.hashPassword = jest.fn(async (pw) => bcrypt.hash(pw, 10));

const BlacklistToken = createMockModel('BlacklistToken');
const HotelIndex = createMockModel('HotelIndex');
const HotelSearchCache = createMockModel('HotelSearchCache');
const Booking = createMockModel('Booking', {
  defaultsFn: (d) => ({
    bookingId: d.bookingId || `BK_${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    bookingReference: d.bookingReference || `REF_${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    status: d.status || 'pending',
    canCancel: d.canCancel !== undefined ? d.canCancel : true,
  }),
  attachBehavior: (b) => {
    b.cancelBooking = jest.fn(async (reason, userId) => {
      b.status = 'cancelled';
      b.cancellation = {
        reason,
        cancelledBy: userId,
        cancelledAt: new Date(),
        refundAmount: b.pricing?.totalAmount || 0,
        cancellationFee: 0,
      };
      return b;
    });
  },
});
const Payment = createMockModel('Payment', {
  defaultsFn: (d) => {
    const paymentId = d.paymentId || `PAY_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    return {
      paymentId,
      status: d.status || 'pending',
      currency: d.currency || 'PKR',
      gateway: {
        ...(d.gateway || {}),
        orderRefNumber: d.gateway?.orderRefNumber || `ORD_${paymentId}_${Date.now()}`,
      },
    };
  },
});
const Quote = createMockModel('Quote', {
  defaultsFn: () => ({ displayCurrency: 'PKR' }),
});
const MarkupRule = createMockModel('MarkupRule', {
  defaultsFn: () => ({ isActive: true, priority: 0, calculationType: 'percentage' }),
});
const Coupon = createMockModel('Coupon', {
  defaultsFn: () => ({ isActive: true, usedCount: 0, applicableDestinations: [] }),
});
const CurrencySettings = createMockModel('CurrencySettings', {
  defaultsFn: () => ({
    commissionPercentage: 0,
    serviceChargePercentage: 1,
    transactionFeePercentage: 1,
    primaryCurrency: 'AED',
    manualRates: { AED: null, EUR: null, USD: null, GBP: null },
    autoFetchRates: true,
    markupPerEuro: 0,
    isActive: true,
  }),
});
const ExchangeRate = createMockModel('ExchangeRate');
const CertificationLog = createMockModel('CertificationLog');
const AdminActivity = createMockModel('AdminActivity');
const Hotel = createMockModel('Hotel');
const Review = createMockModel('Review');
const SupportTicket = createMockModel('SupportTicket');
const Notification = createMockModel('Notification');
const SyncJob = createMockModel('SyncJob');
const SystemSetting = createMockModel('SystemSetting');
const DesignLabFeedback = createMockModel('DesignLabFeedback');
const EmailTemplate = createMockModel('EmailTemplate');
const EmailLog = createMockModel('EmailLog');
const Destination = createMockModel('Destination');
const ScheduledReport = createMockModel('ScheduledReport');
const StaticContent = createMockModel('StaticContent');
const HotelContent = createMockModel('HotelContent');
HotelContent.bulkWrite = jest.fn(async () => ({ ok: 1, modifiedCount: 0, upsertedCount: 0 }));
const origHotelContentReset = HotelContent._reset;
HotelContent._reset = () => {
  origHotelContentReset();
  HotelContent.bulkWrite = jest.fn(async () => ({ ok: 1, modifiedCount: 0, upsertedCount: 0 }));
};
mongoose.models.HotelContent = HotelContent;

const models = {
  User,
  BlacklistToken,
  HotelIndex,
  HotelSearchCache,
  HotelContent,
  Booking,
  Payment,
  Quote,
  MarkupRule,
  Coupon,
  CurrencySettings,
  ExchangeRate,
  CertificationLog,
  AdminActivity,
  Hotel,
  Review,
  SupportTicket,
  Notification,
  SyncJob,
  SystemSetting,
  DesignLabFeedback,
  EmailTemplate,
  EmailLog,
  Destination,
  ScheduledReport,
  StaticContent,
};

jest.doMock(rel('models/user.model'), () => User);
jest.doMock(rel('models/blacklistToken.model'), () => BlacklistToken);
jest.doMock(rel('models/hotelIndex.model'), () => HotelIndex);
jest.doMock(rel('models/hotelsearchcache.model'), () => HotelSearchCache);
jest.doMock(rel('models/booking.model'), () => Booking);
jest.doMock(rel('models/payment.model'), () => Payment);
jest.doMock(rel('models/quote.model'), () => Quote);
jest.doMock(rel('models/markupRule.model'), () => MarkupRule);
jest.doMock(rel('models/coupon.model'), () => Coupon);
jest.doMock(rel('models/currencySettings.model'), () => CurrencySettings);
jest.doMock(rel('models/exchangerate.model'), () => ExchangeRate);
jest.doMock(rel('models/certificationLog.model'), () => CertificationLog);
jest.doMock(rel('models/adminactivity.model'), () => AdminActivity);
jest.doMock(rel('models/hotel.model'), () => Hotel);
jest.doMock(rel('models/review.model'), () => Review);
jest.doMock(rel('models/supportticket.model'), () => SupportTicket);
jest.doMock(rel('models/notification.model'), () => Notification);
jest.doMock(rel('models/syncJob.model'), () => SyncJob);
jest.doMock(rel('models/systemsetting.model'), () => SystemSetting);
jest.doMock(rel('models/designLabFeedback.model'), () => DesignLabFeedback);
jest.doMock(rel('models/emailTemplate.model'), () => EmailTemplate);
jest.doMock(rel('models/emailLog.model'), () => EmailLog);
jest.doMock(rel('models/destination.model'), () => Destination);
jest.doMock(rel('models/scheduledReport.model'), () => ScheduledReport);
jest.doMock(rel('models/staticContent.model'), () => StaticContent);

// ============================================================================
// 6. In-Memory Dynamic `import('node-fetch')` Shim (Zero CLI Flags)
// ============================================================================
function loadWithDynamicFetchShim(absPath) {
  const raw = fs.readFileSync(absPath, 'utf8');
  const transformed = raw
    .replace(/\(\s*await\s+import\s*\(\s*['"]node-fetch['"]\s*\)\s*\)\.default/g, "require('node-fetch')")
    .replace(/await\s+import\s*\(\s*['"]node-fetch['"]\s*\)/g, "require('node-fetch')");
  const dir = path.dirname(absPath);
  const localRequire = (spec) => {
    if (spec.startsWith('./') || spec.startsWith('../')) {
      return require(path.resolve(dir, spec));
    }
    return require(spec);
  };
  const mod = { exports: {} };
  const fn = new Function('exports', 'require', 'module', '__filename', '__dirname', transformed);
  fn(mod.exports, localRequire, mod, absPath, dir);
  return mod.exports;
}

jest.doMock(rel('services/activities.service'), () =>
  loadWithDynamicFetchShim(rel('services/activities.service.js'))
);
jest.doMock(rel('services/activityContent.service'), () =>
  loadWithDynamicFetchShim(rel('services/activityContent.service.js'))
);
jest.doMock(rel('routes/activity.route'), () =>
  loadWithDynamicFetchShim(rel('routes/activity.route.js'))
);
jest.doMock(rel('controllers/locations.controller'), () =>
  loadWithDynamicFetchShim(rel('controllers/locations.controller.js'))
);

// ============================================================================
// 7. Load Real Express App & Real Domain Services
// ============================================================================
const app = require(rel('app'));
Object.defineProperty(mongoose.connection, 'readyState', {
  value: 1,
  writable: true,
  configurable: true,
});
const { createSiteAccessToken, verifySiteAccessToken } = require(rel('middlewares/siteAccess.middleware'));
const PricingEngine = require(rel('services/pricingEngine.service'));
const MarkupEngine = require(rel('services/markupEngine.service'));
const currencyService = require(rel('services/currency.service'));
const cacheUtils = require(rel('utils/cache'));
const googleAuthUtil = require(rel('utils/googleAuth.util'));

// ============================================================================
// 8. Factories, IP Isolator & Reset Helpers
// ============================================================================
let ipCounter = 10;
function nextTestIp() {
  ipCounter += 1;
  const octet3 = Math.floor(ipCounter / 250) + 1;
  const octet4 = (ipCounter % 250) + 1;
  return `198.51.${octet3}.${octet4}`;
}

async function seedUserAndJwt(overrides = {}) {
  const userId = overrides._id || new mongoose.Types.ObjectId().toString();
  const userDoc = new User({
    _id: userId,
    email: overrides.email || `user_${userId.slice(-6)}@test.com`,
    password: overrides.password || 'hashed-password-placeholder',
    fullname: overrides.fullname || { firstname: 'Test', lastname: 'User' },
    phone: overrides.phone || '+923001234567',
    role: overrides.role || 'user',
    status: overrides.status || 'active',
    isDeleted: overrides.isDeleted || false,
    ...overrides,
  });
  await userDoc.save();
  const token = userDoc.generateAuthToken();
  return { user: userDoc, token };
}

function createUserJwt(overrides = {}) {
  const userId = overrides._id || new mongoose.Types.ObjectId().toString();
  const userDoc = new User({
    _id: userId,
    email: overrides.email || `user_${userId.slice(-6)}@test.com`,
    password: overrides.password || 'hashed-password-placeholder',
    fullname: overrides.fullname || { firstname: 'Ali', lastname: 'Khan' },
    phone: overrides.phone || '+923001234567',
    role: overrides.role || 'user',
    status: overrides.status || 'active',
    isDeleted: overrides.isDeleted || false,
    ...overrides,
  });
  User._store.push(userDoc);
  const token = jwt.sign(
    { _id: userDoc._id, role: userDoc.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '1h' }
  );
  return { user: userDoc, token };
}

function createAdminJwt(overrides = {}) {
  return createUserJwt({
    role: 'admin',
    email: overrides.email || `admin_${Date.now()}@telitrip.com`,
    fullname: { firstname: 'Admin', lastname: 'User' },
    ...overrides,
  });
}

function createSuperAdminJwt(overrides = {}) {
  return createUserJwt({
    role: 'super_admin',
    email: overrides.email || `superadmin_${Date.now()}@telitrip.com`,
    fullname: { firstname: 'Super', lastname: 'Admin' },
    ...overrides,
  });
}

function authedHeaders({ token = null, siteAccess = true, ip = null } = {}) {
  const headers = {
    'X-Forwarded-For': ip || nextTestIp(),
  };
  if (siteAccess) {
    headers['x-site-access-token'] = typeof siteAccess === 'string' ? siteAccess : createSiteAccessToken();
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function defaultOpenCageResponse(city = 'Dubai', lat = 25.2048, lng = 55.2708) {
  return makeFetchResponse(200, {
    results: [
      {
        geometry: { lat, lng },
        components: { city },
      },
    ],
  });
}

function resetSandboxState() {
  Object.values(models).forEach((m) => m._reset());
  nodeFetchMock.mockReset();
  nodeFetchMock.mockImplementation(async () => makeFetchResponse(200, {}));
  globalFetchMock.mockReset();
  globalFetchMock.mockImplementation(async () => makeFetchResponse(200, {}));
  mockAxiosInstance.get.mockReset().mockResolvedValue({ data: {} });
  mockAxiosInstance.post.mockReset().mockResolvedValue({ data: {} });
  mockAxiosInstance.put.mockReset().mockResolvedValue({ data: {} });
  mockAxiosInstance.delete.mockReset().mockResolvedValue({ data: {} });
  mockAxiosInstance.request.mockReset().mockResolvedValue({ data: {} });
  sendMailMock.mockClear();
  connectToDbMock.mockClear();

  MarkupEngine.invalidateCache();
  if (typeof cacheUtils.clearCache === 'function') cacheUtils.clearCache();
  if (typeof googleAuthUtil.clearGoogleJwksCache === 'function') googleAuthUtil.clearGoogleJwksCache();

  mongoose.connection.readyState = 1;
  process.env.NODE_ENV = 'test';
  process.env.HOTELBEDS_ENV = 'test';
  process.env.HOTELBEDS_API_KEY = 'qa_hb_api_key_secret';
  process.env.HOTELBEDS_SECRET = 'qa_hb_secret_value';
  process.env.TRANSFERS_API_KEY = 'qa-trf-key';
  process.env.TRANSFERS_SECRET = 'qa-trf-secret';
  process.env.ACTIVITIES_API_KEY = 'qa-act-key';
  process.env.ACTIVITIES_SECRET = 'qa-act-secret';
  process.env.SITE_ACCESS_ENABLED = 'true';
  process.env.SITE_ACCESS_SECRET = 'qa-site-secret-key';
  process.env.SITE_ACCESS_PASSCODE = 'qa-passcode-99';
  process.env.JWT_SECRET = 'qa-jwt-secret-key';
  process.env.HBL_WEBHOOK_SECRET = 'qa-hbl-webhook-secret';
  delete process.env.HBL_PUBLIC_KEY_PEM;
  delete process.env.MERCHANT_PRIVATE_KEY_PEM;
}

module.exports = {
  app,
  rel,
  models,
  nodeFetchMock,
  globalFetchMock,
  mockAxiosInstance,
  httpsGetSpy,
  sendMailMock,
  connectToDbMock,
  makeFetchResponse,
  defaultOpenCageResponse,
  loadWithDynamicFetchShim,
  PricingEngine,
  MarkupEngine,
  currencyService,
  cacheUtils,
  createSiteAccessToken,
  verifySiteAccessToken,
  createUserJwt,
  createAdminJwt,
  createSuperAdminJwt,
  seedUserAndJwt,
  authedHeaders,
  nextTestIp,
  resetSandboxState,
  testRsaKeyPair,
  setTestHblRsaKeys,
};
