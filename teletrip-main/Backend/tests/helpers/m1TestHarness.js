const path = require('path');
const jwt = require('jsonwebtoken');

// Configure deterministic sandboxed environment BEFORE requiring app or middleware
process.env.NODE_ENV = 'test';
process.env.DB_CONNECT = 'mongodb://127.0.0.1:27017/telitrip_qa_test';
process.env.JWT_SECRET = 'qa-m1-test-jwt-secret-key-2026';
process.env.JWT_EXPIRES_IN = '1d';
process.env.SITE_ACCESS_ENABLED = 'true';
process.env.SITE_ACCESS_SECRET = 'qa-m1-test-site-access-secret-2026';
process.env.SITE_ACCESS_PASSCODE = 'TelitripQaPass2026';
process.env.HOTELBEDS_ENV = 'test';
process.env.HOTELBEDS_API_KEY = '';
process.env.HOTELBEDS_SECRET = '';
process.env.GOOGLE_CLIENT_ID = 'qa-m1-google-client.apps.googleusercontent.com';
process.env.ENABLE_FILE_LOGGING = 'false';

function createChainableQuery(defaultValue = null) {
  let resolved = defaultValue;
  const query = {
    select: jest.fn(() => query),
    populate: jest.fn(() => query),
    sort: jest.fn(() => query),
    skip: jest.fn(() => query),
    limit: jest.fn(() => query),
    lean: jest.fn(() => query),
    exec: jest.fn(async () => resolved),
    then: (onFulfilled, onRejected) => Promise.resolve(resolved).then(onFulfilled, onRejected),
    catch: (onRejected) => Promise.resolve(resolved).catch(onRejected),
    setResult: (val) => {
      resolved = val;
      return query;
    }
  };
  return query;
}

function createModelMock(defaultDocs = []) {
  const ModelMock = jest.fn(function (data = {}) {
    const instance = {
      ...data,
      _id: data._id || '507f1f77bcf86cd799439099',
      save: jest.fn(async function () {
        return this;
      }),
      populate: jest.fn(async function () {
        return this;
      }),
      toObject: jest.fn(function () {
        const clone = { ...this };
        delete clone.save;
        delete clone.populate;
        delete clone.toObject;
        return clone;
      }),
      toJSON: jest.fn(function () {
        const clone = { ...this };
        delete clone.password;
        delete clone.save;
        delete clone.populate;
        delete clone.toObject;
        delete clone.toJSON;
        return clone;
      })
    };
    return instance;
  });

  ModelMock.find = jest.fn(() => createChainableQuery(defaultDocs));
  ModelMock.findOne = jest.fn(() => createChainableQuery(null));
  ModelMock.findById = jest.fn(() => createChainableQuery(null));
  ModelMock.findByIdAndUpdate = jest.fn(() => createChainableQuery(null));
  ModelMock.findByIdAndDelete = jest.fn(() => createChainableQuery(null));
  ModelMock.findOneAndUpdate = jest.fn(() => createChainableQuery(null));
  ModelMock.findOneAndDelete = jest.fn(() => createChainableQuery(null));
  ModelMock.create = jest.fn(async (doc) => new ModelMock(doc));
  ModelMock.countDocuments = jest.fn(async () => 0);
  ModelMock.deleteMany = jest.fn(async () => ({ deletedCount: 0 }));
  ModelMock.updateMany = jest.fn(async () => ({ modifiedCount: 0 }));
  ModelMock.updateOne = jest.fn(async () => ({ modifiedCount: 1 }));
  ModelMock.aggregate = jest.fn(async () => []);
  ModelMock.paginate = jest.fn(async () => ({
    docs: [],
    totalDocs: 0,
    limit: 10,
    page: 1,
    totalPages: 1
  }));
  ModelMock.insertMany = jest.fn(async (docs) => docs);

  return ModelMock;
}

const connectToDbMock = jest.fn(async () => {});
const nodeFetchMock = jest.fn();
const sendMailMock = jest.fn(async () => ({ messageId: '<qa-mock-msg>' }));
const transporterMock = {
  sendMail: sendMailMock,
  verify: jest.fn(async () => true)
};
const nodemailerMock = {
  createTransport: jest.fn(() => transporterMock)
};
const loggerMock = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  performance: jest.fn(),
  hblApiCall: jest.fn(),
  securityEvent: jest.fn(),
  audit: jest.fn()
};
const emailQueueMock = {
  add: jest.fn(async () => ({ id: 'mock-job' })),
  process: jest.fn()
};

const models = {
  userModel: createModelMock(),
  blacklistTokenModel: createModelMock(),
  bookingModel: createModelMock(),
  paymentModel: createModelMock(),
  hotelModel: createModelMock(),
  certificationLogModel: createModelMock(),
  couponModel: createModelMock(),
  markupRuleModel: createModelMock(),
  scheduledReportModel: createModelMock(),
  adminActivityModel: createModelMock(),
  supportTicketModel: createModelMock(),
  reviewModel: createModelMock(),
  notificationModel: createModelMock(),
  systemSettingModel: createModelMock(),
  syncJobModel: createModelMock(),
  designLabFeedbackModel: createModelMock(),
  emailTemplateModel: createModelMock(),
  emailLogModel: createModelMock(),
  hotelIndexModel: createModelMock(),
  hotelSearchCacheModel: createModelMock(),
  destinationModel: createModelMock(),
  currencySettingsModel: createModelMock(),
  exchangeRateModel: createModelMock(),
  quoteModel: createModelMock(),
  staticContentModel: createModelMock()
};

const backendRoot = path.resolve(__dirname, '../..');
const rel = (p) => path.join(backendRoot, p);

jest.doMock('dotenv', () => ({ config: jest.fn(() => ({ parsed: {} })) }));
jest.doMock(rel('db/db'), () => connectToDbMock);
jest.doMock(rel('middlewares/upload.middleware'), () => {
  const passThrough = () => (req, res, next) => next();
  return {
    single: passThrough,
    array: passThrough,
    fields: passThrough,
    any: passThrough,
    none: passThrough,
    handleUploadError: (err, req, res, next) => next(err)
  };
});
jest.doMock(rel('utils/logger.util'), () => loggerMock);
jest.doMock('nodemailer', () => nodemailerMock);
jest.doMock('node-fetch', () => nodeFetchMock);
jest.doMock(rel('config/mtls.config'), () => ({ getMTLSAgent: jest.fn(() => null) }));
jest.doMock(rel('services/emailQueue.service'), () => ({ emailQueue: emailQueueMock }));
jest.doMock(rel('services/hotelbeds.booking.service'), () => ({
  cancelBookingWithHotelbeds: jest.fn(async () => ({ success: false, error: 'mocked' })),
  confirmBookingWithHotelbeds: jest.fn(async () => ({ success: false, error: 'mocked' }))
}));
jest.doMock(rel('services/hotelbeds.content.service'), () => ({
  getHotelContent: jest.fn(async () => null)
}));
jest.doMock(rel('services/hotelSync.service'), () => ({
  runHotelContentSync: jest.fn(async () => ({})),
  getLatestSyncStatus: jest.fn(async () => null),
  getSyncJobs: jest.fn(async () => [])
}));
jest.doMock(rel('services/hotelbeds.staticcontent.service'), () => ({
  STATIC_CONTENT_TYPES: [],
  runStaticContentSync: jest.fn(async () => ({})),
  getLatestStaticSyncStatus: jest.fn(async () => null),
  getStaticContentCounts: jest.fn(async () => ({}))
}));
jest.doMock(rel('services/hotelbeds.reconciliation.service'), () => ({
  runReconciliation: jest.fn(async () => ({})),
  fetchHotelbedsBookingDetail: jest.fn(async () => null)
}));

jest.doMock(rel('models/user.model'), () => models.userModel);
jest.doMock(rel('models/blacklistToken.model'), () => models.blacklistTokenModel);
jest.doMock(rel('models/booking.model'), () => models.bookingModel);
jest.doMock(rel('models/payment.model'), () => models.paymentModel);
jest.doMock(rel('models/hotel.model'), () => models.hotelModel);
jest.doMock(rel('models/certificationLog.model'), () => models.certificationLogModel);
jest.doMock(rel('models/coupon.model'), () => models.couponModel);
jest.doMock(rel('models/markupRule.model'), () => models.markupRuleModel);
jest.doMock(rel('models/scheduledReport.model'), () => models.scheduledReportModel);
jest.doMock(rel('models/adminactivity.model'), () => models.adminActivityModel);
jest.doMock(rel('models/supportticket.model'), () => models.supportTicketModel);
jest.doMock(rel('models/review.model'), () => models.reviewModel);
jest.doMock(rel('models/notification.model'), () => models.notificationModel);
jest.doMock(rel('models/systemsetting.model'), () => models.systemSettingModel);
jest.doMock(rel('models/syncJob.model'), () => models.syncJobModel);
jest.doMock(rel('models/designLabFeedback.model'), () => models.designLabFeedbackModel);
jest.doMock(rel('models/emailTemplate.model'), () => models.emailTemplateModel);
jest.doMock(rel('models/emailLog.model'), () => models.emailLogModel);
jest.doMock(rel('models/hotelIndex.model'), () => models.hotelIndexModel);
jest.doMock(rel('models/hotelsearchcache.model'), () => models.hotelSearchCacheModel);
jest.doMock(rel('models/destination.model'), () => models.destinationModel);
jest.doMock(rel('models/currencySettings.model'), () => models.currencySettingsModel);
jest.doMock(rel('models/exchangerate.model'), () => models.exchangeRateModel);
jest.doMock(rel('models/quote.model'), () => models.quoteModel);
jest.doMock(rel('models/staticContent.model'), () => models.staticContentModel);

const app = require('../../app');
const { createSiteAccessToken } = require('../../middlewares/siteAccess.middleware');

let ipCounter = 10;
function nextIp() {
  ipCounter += 1;
  const octet3 = Math.floor(ipCounter / 250) + 1;
  const octet4 = (ipCounter % 250) + 1;
  return `10.10.${octet3}.${octet4}`;
}

function makeJwt(userId = '507f1f77bcf86cd799439011', overrides = {}) {
  return jwt.sign(
    { _id: userId, ...overrides },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
}

function makeSiteAccessToken() {
  return createSiteAccessToken();
}

function resetModelDefaults() {
  Object.values(models).forEach((m) => {
    m.mockClear();
    Object.values(m).forEach((prop) => {
      if (typeof prop === 'function' && typeof prop.mockClear === 'function') {
        prop.mockClear();
      }
    });
    m.find.mockImplementation(() => createChainableQuery([]));
    m.findOne.mockImplementation(() => createChainableQuery(null));
    m.findById.mockImplementation(() => createChainableQuery(null));
    m.findByIdAndUpdate.mockImplementation(() => createChainableQuery(null));
    m.findByIdAndDelete.mockImplementation(() => createChainableQuery(null));
    m.findOneAndUpdate.mockImplementation(() => createChainableQuery(null));
    m.findOneAndDelete.mockImplementation(() => createChainableQuery(null));
    m.create.mockImplementation(async (doc) => new m(doc));
    m.countDocuments.mockImplementation(async () => 0);
    m.deleteMany.mockImplementation(async () => ({ deletedCount: 0 }));
    m.updateMany.mockImplementation(async () => ({ modifiedCount: 0 }));
    m.updateOne.mockImplementation(async () => ({ modifiedCount: 1 }));
    m.aggregate.mockImplementation(async () => []);
    m.paginate.mockImplementation(async () => ({
      docs: [],
      totalDocs: 0,
      limit: 10,
      page: 1,
      totalPages: 1
    }));
    m.insertMany.mockImplementation(async (docs) => docs);
  });
  nodeFetchMock.mockReset();
  sendMailMock.mockClear();
  loggerMock.info.mockClear();
  loggerMock.warn.mockClear();
  loggerMock.error.mockClear();
  loggerMock.debug.mockClear();
  loggerMock.performance.mockClear();
  loggerMock.hblApiCall.mockClear();
  loggerMock.securityEvent.mockClear();
  loggerMock.audit.mockClear();
}

module.exports = {
  app,
  models,
  connectToDbMock,
  nodeFetchMock,
  nodemailerMock,
  sendMailMock,
  loggerMock,
  emailQueueMock,
  createChainableQuery,
  resetModelDefaults,
  makeJwt,
  makeSiteAccessToken,
  nextIp
};
