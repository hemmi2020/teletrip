const crypto = require('crypto');
const fetch = require('node-fetch');
const forge = require('node-forge');
const logger = require('../utils/logger.util');

// HBLPay Configuration - Strictly read from environment (no hardcoded credentials)
const HBL_CHANNEL = process.env.HBL_CHANNEL || 'HBLPay_Teli_Website';
const HBL_TYPE_ID = '0';
const HBL_TIMEOUT = parseInt(process.env.HBL_TIMEOUT, 10) || 30000;
const HBL_RETRY_ATTEMPTS = parseInt(process.env.HBL_RETRY_ATTEMPTS, 10) || 3;

function getHblConfig() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    isProduction: isProd,
    userId: process.env.HBLPAY_USER_ID || '',
    password: process.env.HBLPAY_PASSWORD || '',
    publicKey: process.env.HBL_PUBLIC_KEY_PEM || '',
    privateKey: process.env.MERCHANT_PRIVATE_KEY_PEM || '',
    apiUrl: isProd ? process.env.HBL_PRODUCTION_API_URL : process.env.HBL_SANDBOX_API_URL,
    redirectUrl: isProd ? process.env.HBL_PRODUCTION_REDIRECT_URL : process.env.HBL_SANDBOX_REDIRECT_URL,
    channel: process.env.HBL_CHANNEL || HBL_CHANNEL
  };
}

const https = require('https');

// Secure HTTPS agent with strict TLS certificate verification
const httpsAgent = new https.Agent({
  rejectUnauthorized: true,
  timeout: HBL_TIMEOUT,
  keepAlive: true,
  maxSockets: 50
});


// ==================== NATIVE CRYPTO VERSION OF YOUR WORKING FUNCTION ====================

// Native equivalent of parseGarbledData function
function parseGarbledDataNative(rawDecryptedData) {
  try {
    console.log('🔧 [PARSE-NATIVE] Parsing garbled binary data...');
    
    if (!rawDecryptedData) return {};
    
    // Convert to string and extract readable ASCII characters
    let cleanText = '';
    for (let i = 0; i < rawDecryptedData.length; i++) {
      const char = rawDecryptedData[i];
      const code = char.charCodeAt(0);
      
      // Keep printable ASCII characters and common symbols
      if ((code >= 32 && code <= 126) || code === 10 || code === 13) {
        cleanText += char;
      }
    }
    
    console.log('📝 [PARSE-NATIVE] Extracted clean text:', cleanText);
    
    // Look for parameter patterns in the clean text
    const paramPatterns = [
      /RESPONSE_CODE=([^&\s]+)/,
      /RESPONSE_MESSAGE=([^&]+?)(?=&|$)/,
      /ORDER_REF_NUMBER=([^&\s]+)/,
      /PAYMENT_TYPE=([^&\s]+)/,
      /CARD_NUM_MASKED=([^&\s]+)/,
      /TRANSACTION_ID=([^&\s]+)/,
      /TXN_ID=([^&\s]+)/,
      /GUID=([^&\s]+)/,
      /DISCOUNTED_AMOUNT=([^&\s]+)/,
      /DISCOUNT_CAMPAIGN_ID=([^&\s]+)/
    ];
    
    const params = {};
    
    // Try to find parameters in the clean text
    for (const pattern of paramPatterns) {
      const match = cleanText.match(pattern);
      if (match) {
        const key = pattern.source.split('=')[0].replace(/[()[\]]/g, '');
        params[key] = decodeURIComponent(match[1] || '').trim();
        console.log(`📝 [PARSE-NATIVE] Found ${key}:`, params[key]);
      }
    }
    
    // If standard parsing fails, try alternative methods
    if (Object.keys(params).length === 0) {
      console.log('🔄 [PARSE-NATIVE] Trying alternative parsing methods...');
      
      // Look for any text that contains "RESPONSE" or "ORDER"
      const responseMatch = cleanText.match(/.*RESPONSE.*?(\d+)/);
      const orderMatch = cleanText.match(/.*ORDER.*?([A-Z0-9_]+)/);
      
      if (responseMatch) {
        params.RESPONSE_CODE = responseMatch[1];
        console.log('📝 [PARSE-NATIVE] Alternative found RESPONSE_CODE:', params.RESPONSE_CODE);
      }
      
      if (orderMatch) {
        params.ORDER_REF_NUMBER = orderMatch[1];
        console.log('📝 [PARSE-NATIVE] Alternative found ORDER_REF_NUMBER:', params.ORDER_REF_NUMBER);
      }
    }
    
    return params;
    
  } catch (error) {
    console.error('❌ [PARSE-NATIVE] Parsing failed:', error.message);
    return {};
  }
}

function enhancedDecryptionNative(encryptedData, privateKeyPem) {
  try {
    console.log('\n🔧 [ENHANCED-NATIVE] Starting enhanced decryption with Node.js crypto...');
    console.log('🌐 [ENHANCED-NATIVE] Environment:', process.env.NODE_ENV);
    console.log('📦 [ENHANCED-NATIVE] Platform:', process.platform);
    
    if (!encryptedData || !privateKeyPem) {
      console.log('❌ [ENHANCED-NATIVE] Missing encrypted data or private key');
      return {};
    }
    
    // Step 1: Fix URL encoding issues (exact same as your Node Forge version)
    let cleanData = encryptedData.trim();
    cleanData = cleanData.replace(/ /g, '+');
    cleanData = cleanData.replace(/%2B/g, '+');
    cleanData = cleanData.replace(/%2F/g, '/');
    cleanData = cleanData.replace(/%3D/g, '=');
    
    console.log('🧹 [ENHANCED-NATIVE] Cleaned data length:', cleanData.length);
    
    // Step 2: Try standard PKCS1 decryption first (fallback for standard cases)
    try {
      console.log('🔄 [ENHANCED-NATIVE] Trying standard PKCS1 decryption...');
      
      const encryptedBuffer = Buffer.from(cleanData, 'base64');
      console.log('📦 [ENHANCED-NATIVE] Buffer length:', encryptedBuffer.length);
      
      if (encryptedBuffer.length === 512) {
        // Perfect block size - try standard decryption first
        const standardResult = crypto.privateDecrypt({
          key: privateKeyPem,
          padding: crypto.constants.RSA_PKCS1_PADDING
        }, encryptedBuffer);
        
        const standardString = standardResult.toString('utf8');
        if (standardString && standardString.includes('RESPONSE_CODE')) {
          console.log('✅ [ENHANCED-NATIVE] Standard PKCS1 decryption successful');
          const params = {};
          standardString.split('&').forEach(pair => {
            if (pair.includes('=')) {
              const [key, ...valueParts] = pair.split('=');
              params[key.trim()] = decodeURIComponent(valueParts.join('=') || '');
            }
          });
          return params;
        }
      }
    } catch (standardError) {
      console.log('❌ [ENHANCED-NATIVE] Standard PKCS1 method failed:', standardError.message);
    }
    
    // Step 3: Use Node.js crypto with NO_PADDING (YOUR WORKING METHOD)
    try {
      console.log('🔄 [ENHANCED-NATIVE] Trying Node.js crypto NO_PADDING (your working method)...');
      
      const encryptedBuffer = Buffer.from(cleanData, 'base64');
      console.log('📦 [ENHANCED-NATIVE] Buffer length for NO_PADDING:', encryptedBuffer.length);
      
      const decrypted = crypto.privateDecrypt({
        key: privateKeyPem,
        padding: crypto.constants.RSA_NO_PADDING
      }, encryptedBuffer);
      
      console.log('✅ [ENHANCED-NATIVE] Node.js NO_PADDING decryption successful');
      console.log('📊 [ENHANCED-NATIVE] Decrypted buffer length:', decrypted.length);
      
      // Parse the garbled binary data (exact same method as your Node Forge version)
      const decryptedString = decrypted.toString('binary');
      console.log('📝 [ENHANCED-NATIVE] Binary string length:', decryptedString.length);
      console.log('📝 [ENHANCED-NATIVE] Binary string sample (first 100 chars):', 
                  decryptedString.substring(0, 100).replace(/[^\x20-\x7E]/g, ' '));
      
      const params = parseGarbledDataNative(decryptedString);
      
      if (Object.keys(params).length > 0) {
        console.log('✅ [ENHANCED-NATIVE] Successfully parsed parameters from binary data');
        return params;
      }
      
      // Fallback: try different string encodings (exact same as your version)
      console.log('🔄 [ENHANCED-NATIVE] Trying alternative encodings...');
      const encodings = ['utf8', 'ascii', 'latin1'];
      for (const encoding of encodings) {
        try {
          console.log(`🔄 [ENHANCED-NATIVE] Trying ${encoding} encoding...`);
          const testString = decrypted.toString(encoding);
          const testParams = parseGarbledDataNative(testString);
          if (Object.keys(testParams).length > 0) {
            console.log(`✅ [ENHANCED-NATIVE] Success with ${encoding} encoding`);
            return testParams;
          }
        } catch (encodingError) {
          console.log(`❌ [ENHANCED-NATIVE] ${encoding} encoding failed:`, encodingError.message);
          // Continue to next encoding
        }
      }
      
    } catch (cryptoError) {
      console.log('❌ [ENHANCED-NATIVE] Node.js crypto NO_PADDING failed:', cryptoError.message);
      console.log('❌ [ENHANCED-NATIVE] Crypto error code:', cryptoError.code);
      console.log('❌ [ENHANCED-NATIVE] Crypto error stack:', cryptoError.stack);
    }
    
    // Step 4: Try OAEP padding as last resort
    try {
      console.log('🔄 [ENHANCED-NATIVE] Trying OAEP padding as last resort...');
      
      const encryptedBuffer = Buffer.from(cleanData, 'base64');
      const decrypted = crypto.privateDecrypt({
        key: privateKeyPem,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING
      }, encryptedBuffer);
      
      const decryptedString = decrypted.toString('binary');
      const params = parseGarbledDataNative(decryptedString);
      
      if (Object.keys(params).length > 0) {
        console.log('✅ [ENHANCED-NATIVE] OAEP padding successful');
        return params;
      }
      
    } catch (oaepError) {
      console.log('❌ [ENHANCED-NATIVE] OAEP padding failed:', oaepError.message);
    }
    
    console.log('❌ [ENHANCED-NATIVE] All decryption methods failed');
    return {};
    
  } catch (error) {
    console.error('💥 [ENHANCED-NATIVE] Fatal error:', error.message);
    console.error('💥 [ENHANCED-NATIVE] Error stack:', error.stack);
    console.log('🔍 [ENHANCED-NATIVE] Debug info:');
    console.log('   - Node version:', process.version);
    console.log('   - Platform:', process.platform);
    console.log('   - Architecture:', process.arch);
    console.log('   - Memory usage:', JSON.stringify(process.memoryUsage(), null, 2));
    return {};
  }
}


function decryptHBLResponseNodeForge(encryptedData, privateKeyPem) {
  try {
    console.log('\n🔐 [DECRYPT] Starting multi-method decryption...');
    
    if (!encryptedData || !privateKeyPem) {
      console.log('❌ [DECRYPT] Missing data or key');
      return {};
    }

    // Step 1: Clean the data
    let cleanData = encryptedData.trim();
    cleanData = cleanData.replace(/ /g, '+');
    cleanData = cleanData.replace(/%2B/g, '+');
    cleanData = cleanData.replace(/%2F/g, '/');
    cleanData = cleanData.replace(/%3D/g, '=');
    
    console.log('📏 [DECRYPT] Clean data length:', cleanData.length);
    console.log('📏 [DECRYPT] First 50 chars:', cleanData.substring(0, 50));

    // Step 2: Load keys
    const forgePrivateKey = forge.pki.privateKeyFromPem(privateKeyPem);
    console.log('🔑 [DECRYPT] Private key loaded');

    // Step 3: Decode Base64
    const encryptedBytes = forge.util.decode64(cleanData);
    console.log('📦 [DECRYPT] Decoded length:', encryptedBytes.length);

    // ============================================================================
    // TRY MULTIPLE DECRYPTION METHODS
    // ============================================================================
    
    const methods = [
      {
        name: 'node-forge PKCS1 v1.5',
        decrypt: () => forgePrivateKey.decrypt(encryptedBytes, 'RSAES-PKCS1-V1_5')
      },
      {
        name: 'node-forge PKCS1 (RSA-OAEP with SHA-1)',
        decrypt: () => forgePrivateKey.decrypt(encryptedBytes, 'RSA-OAEP', {
          md: forge.md.sha1.create()
        })
      },
      {
        name: 'node-forge PKCS1 (RSA-OAEP with SHA-256)',
        decrypt: () => forgePrivateKey.decrypt(encryptedBytes, 'RSA-OAEP', {
          md: forge.md.sha256.create()
        })
      },
      {
        name: 'node-forge RAW (no padding)',
        decrypt: () => forgePrivateKey.decrypt(encryptedBytes, null)
      },
      {
        name: 'node-forge RAW with manual PKCS1 removal',
        decrypt: () => {
          const raw = forgePrivateKey.decrypt(encryptedBytes, null);
          // Remove PKCS1 padding manually
          const buffer = forge.util.createBuffer(raw, 'raw');
          const bytes = buffer.bytes();
          
          // Find the 0x00 separator after padding
          let i = 2; // Skip first two bytes (0x00 0x02 for PKCS1)
          while (i < bytes.length && bytes.charCodeAt(i) !== 0x00) {
            i++;
          }
          i++; // Skip the 0x00 byte
          
          return bytes.substring(i);
        }
      },
      {
        name: 'Native crypto PKCS1 OAEP (SHA-1)',
        decrypt: () => {
          const buffer = Buffer.from(cleanData, 'base64');
          return crypto.privateDecrypt({
            key: privateKeyPem,
            padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
            oaepHash: 'sha1'
          }, buffer).toString('utf8');
        }
      },
      {
        name: 'Native crypto PKCS1 OAEP (SHA-256)',
        decrypt: () => {
          const buffer = Buffer.from(cleanData, 'base64');
          return crypto.privateDecrypt({
            key: privateKeyPem,
            padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
            oaepHash: 'sha256'
          }, buffer).toString('utf8');
        }
      },
      {
        name: 'Native crypto NO PADDING',
        decrypt: () => {
          const buffer = Buffer.from(cleanData, 'base64');
          const decrypted = crypto.privateDecrypt({
            key: privateKeyPem,
            padding: crypto.constants.RSA_NO_PADDING
          }, buffer);
          
          // Extract readable text from binary
          let result = '';
          for (let i = 0; i < decrypted.length; i++) {
            const code = decrypted[i];
            if ((code >= 32 && code <= 126) || code === 10 || code === 13) {
              result += String.fromCharCode(code);
            }
          }
          return result;
        }
      }
    ];

    // Try each method
    for (const method of methods) {
      try {
        console.log(`\n🔄 [DECRYPT] Trying: ${method.name}...`);
        const decrypted = method.decrypt();
        
        console.log('✅ [DECRYPT] Method succeeded!');
        console.log('📝 [DECRYPT] Decrypted length:', decrypted.length);
        console.log('📝 [DECRYPT] Sample:', decrypted.substring(0, 200));
        
        // Try to parse
        const params = parseDecryptedParams(decrypted);
        
        if (params && Object.keys(params).length > 0) {
          console.log(`🎉 [DECRYPT] SUCCESS with method: ${method.name}`);
          console.log('📋 [DECRYPT] Parameters found:', Object.keys(params));
          return params;
        } else {
          console.log(`⚠️ [DECRYPT] Method worked but no parameters parsed`);
        }
        
      } catch (methodError) {
        console.log(`❌ [DECRYPT] ${method.name} failed:`, methodError.message);
      }
    }

    console.log('❌ [DECRYPT] All methods failed');
    return {};

  } catch (error) {
    console.error('❌ [DECRYPT] Fatal error:', error.message);
    return {};
  }
}

// ==================== PARSE DECRYPTED PARAMETERS ====================
function parseDecryptedParams(decryptedString) {
  try {
    console.log('🔍 [PARSE] Starting to parse...');
    
    if (!decryptedString || decryptedString.length === 0) {
      console.log('❌ [PARSE] Empty string');
      return {};
    }
    
    const params = {};
    
    // Method 1: Standard query string format (key=value&key=value)
    if (decryptedString.includes('=') && decryptedString.includes('&')) {
      console.log('🔍 [PARSE] Trying query string format...');
      
      const pairs = decryptedString.split('&');
      for (const pair of pairs) {
        if (pair.includes('=')) {
          const [key, ...valueParts] = pair.split('=');
          const value = valueParts.join('=');
          
          if (key && value) {
            try {
              params[key.trim()] = decodeURIComponent(value.trim());
              console.log(`✅ [PARSE] ${key.trim()}: ${params[key.trim()]}`);
            } catch {
              params[key.trim()] = value.trim();
              console.log(`⚠️ [PARSE] ${key.trim()}: ${value.trim()} (raw)`);
            }
          }
        }
      }
    }
    
    // Method 2: Try regex patterns if Method 1 failed
    if (Object.keys(params).length === 0) {
      console.log('🔍 [PARSE] Trying regex patterns...');
      
      const patterns = {
        RESPONSE_CODE: /RESPONSE_CODE[=:]([^&\s\n]+)/i,
        RESPONSE_MESSAGE: /RESPONSE_MESSAGE[=:]([^&\n]+)/i,
        ORDER_REF_NUMBER: /ORDER_REF_NUMBER[=:]([^&\s\n]+)/i,
        REFERENCE_NUMBER: /REFERENCE_NUMBER[=:]([^&\s\n]+)/i,
        TRANSACTION_ID: /TRANSACTION_ID[=:]([^&\s\n]+)/i,
        TXN_ID: /TXN_ID[=:]([^&\s\n]+)/i,
        GUID: /GUID[=:]([^&\s\n]+)/i,
        PAYMENT_TYPE: /PAYMENT_TYPE[=:]([^&\s\n]+)/i,
        CARD_NUM_MASKED: /CARD_NUM_MASKED[=:]([^&\s\n]+)/i,
        SESSION_ID: /SESSION_ID[=:]([^&\s\n]+)/i,
        AMOUNT: /AMOUNT[=:]([^&\s\n]+)/i,
        CURRENCY: /CURRENCY[=:]([^&\s\n]+)/i
      };
      
      for (const [key, pattern] of Object.entries(patterns)) {
        const match = decryptedString.match(pattern);
        if (match && match[1]) {
          params[key] = match[1].trim();
          console.log(`✅ [PARSE] ${key}: ${params[key]}`);
        }
      }
    }
    
    // Method 3: Try JSON parsing
    if (Object.keys(params).length === 0) {
      console.log('🔍 [PARSE] Trying JSON parsing...');
      try {
        const jsonData = JSON.parse(decryptedString);
        Object.assign(params, jsonData);
        console.log('✅ [PARSE] Parsed as JSON');
      } catch {
        console.log('❌ [PARSE] Not valid JSON');
      }
    }
    
    console.log(`📊 [PARSE] Total parameters: ${Object.keys(params).length}`);
    return params;

  } catch (error) {
    console.error('❌ [PARSE] Error:', error.message);
    return {};
  }
} 









// Generate unique IDs with better entropy
function generatePaymentId() {
  const timestamp = Date.now();
  const randomBytes = crypto.randomBytes(4).toString('hex');
  return `PAY_${timestamp}_${randomBytes}`;
}

function generateOrderId() {
  const timestamp = Date.now();
  const randomBytes = crypto.randomBytes(3).toString('hex');
  return `ORD_${timestamp}_${randomBytes}`;
}

// Enhanced RSA encryption with error handling
function encryptHBLData(data, publicKey) {
  if (!publicKey) {
    const error = new Error('HBL public key not configured');
    error.code = 'MISSING_PUBLIC_KEY';
    throw error;
  }
  try {
    const stringData = String(data);
    
    // Use Node.js crypto for RSA encryption (more reliable than NodeRSA for this use case)
    const buffer = Buffer.from(stringData, 'utf8');
    const encrypted = crypto.publicEncrypt({
      key: publicKey,
      padding: crypto.constants.RSA_PKCS1_PADDING,
    }, buffer);

    return encrypted.toString('base64');
  } catch (error) {
    console.error('RSA encryption error:', error.message);
    throw error;
  }
}

    

// Recursive parameter encryption EXACTLY like the PHP sample in HBL PDF
function encryptRequestParameters(data, publicKey) {
  if (typeof data !== 'object' || data === null) {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map(item => encryptRequestParameters(item, publicKey));
  }

  const result = {};
  
  for (const [key, value] of Object.entries(data)) {
    // NEVER encrypt USER_ID (per HBL requirements)
    if (key === 'USER_ID') {
      result[key] = value;
      continue;
    }

    // Handle null/undefined
    if (value === null || value === undefined) {
      result[key] = value;
      continue;
    }

    // ✅ FIX 4: For nested objects (ORDER, SHIPPING_DETAIL, ADDITIONAL_DATA)
    // encrypt each value individually, not the whole object
    if (typeof value === 'object' && !Array.isArray(value)) {
      result[key] = {};
      for (const [subKey, subValue] of Object.entries(value)) {
        if (subValue === null || subValue === undefined) {
          result[key][subKey] = subValue;
        } else if (typeof subValue === 'object') {
          // Handle nested arrays (like OrderSummaryDescription or MerchantFields)
          result[key][subKey] = encryptRequestParameters(subValue, publicKey);
        } else {
          // Encrypt the primitive value (fail closed on error)
          result[key][subKey] = encryptHBLData(String(subValue), publicKey);
        }
      }
    }
    // Handle arrays (like OrderSummaryDescription)
    else if (Array.isArray(value)) {
      result[key] = value.map(item => encryptRequestParameters(item, publicKey));
    }
    // Handle primitive values (strings, numbers, booleans)
    else {
      result[key] = encryptHBLData(String(value), publicKey);
    }
  }

  return result;
}

// Enhanced request builder with validation
const buildHBLPayRequest = (paymentData, userId) => {
  const { amount, currency, orderId, bookingData, userData } = paymentData;
  const cfg = getHblConfig();

  // Validate amount parameter
  if (!amount || typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    throw new Error(`Invalid amount parameter: ${amount} (type: ${typeof amount})`);
  }

  const resolvedCurrency = (currency || 'PKR').toUpperCase();
  if (!['PKR', 'USD', 'EUR', 'GBP'].includes(resolvedCurrency)) {
    throw new Error(`Unsupported payment currency: ${resolvedCurrency}`);
  }

  const backendUrl = process.env.BACKEND_URL || 'http://localhost:3000';
  const returnUrl = `${backendUrl}/api/payments/success`;
  const cancelUrl = `${backendUrl}/api/payments/cancel`;

  const request = {
    "USER_ID": cfg.userId,
    "PASSWORD": cfg.password,
    "RETURN_URL": returnUrl,
    "CANCEL_URL": cancelUrl,
    "CHANNEL": cfg.channel,
    "TYPE_ID": HBL_TYPE_ID,
    "ORDER": {
      "DISCOUNT_ON_TOTAL": "0",
      "SUBTOTAL": amount.toFixed(2),
      "OrderSummaryDescription": [
        {
          "ITEM_NAME": bookingData?.hotelName || "HOTEL BOOKING",
          "QUANTITY": "1",
          "UNIT_PRICE": amount.toFixed(2),
          "OLD_PRICE": null,
          "CATEGORY": "Hotel",
          "SUB_CATEGORY": "Room Booking"
        }
      ]
    },
    "SHIPPING_DETAIL": {
      "NAME": "Digital Delivery",
      "ICON_PATH": null,
      "DELIEVERY_DAYS": "0",
      "SHIPPING_COST": "0"
    },
    "ADDITIONAL_DATA": {
      "REFERENCE_NUMBER": orderId || `ORD_${Date.now()}`,
      "CUSTOMER_ID": String(Math.floor(10000000 + Math.random() * 90000000)),
      "CURRENCY": resolvedCurrency,
      "BILL_TO_FORENAME": userData?.firstName || "Guest",
      "BILL_TO_SURNAME": userData?.lastName || "User",
      "BILL_TO_EMAIL": userData?.email || "",
      "BILL_TO_PHONE": userData?.phone || "",
      "BILL_TO_ADDRESS_LINE": userData?.address || "",
      "BILL_TO_ADDRESS_CITY": userData?.city || "Karachi",
      "BILL_TO_ADDRESS_STATE": userData?.state || "SD",
      "BILL_TO_ADDRESS_COUNTRY": userData?.country || "PK",
      "BILL_TO_ADDRESS_POSTAL_CODE": userData?.postalCode || "75500",
      "SHIP_TO_FORENAME": userData?.firstName || "Guest",
      "SHIP_TO_SURNAME": userData?.lastName || "User",
      "SHIP_TO_EMAIL": userData?.email || "",
      "SHIP_TO_PHONE": userData?.phone || "",
      "SHIP_TO_ADDRESS_LINE": userData?.address || "",
      "SHIP_TO_ADDRESS_CITY": userData?.city || "Karachi",
      "SHIP_TO_ADDRESS_STATE": userData?.state || "SD",
      "SHIP_TO_ADDRESS_COUNTRY": userData?.country || "PK",
      "SHIP_TO_ADDRESS_POSTAL_CODE": userData?.postalCode || "75500",
      "MerchantFields": {
        "MDD1": cfg.channel,
        "MDD2": "N",
        "MDD3": "Hotel",
        "MDD4": bookingData?.hotelName || "Hotel Booking",
        "MDD5": userData?.customerId ? "Y" : "N",
        "MDD6": "Digital",
        "MDD7": bookingData?.items?.length?.toString() || "1",
        "MDD8": "PK",
        "MDD9": "0",
        "MDD10": "Hotel",
        "MDD11": bookingData?.checkIn && bookingData?.checkOut
          ? `${bookingData.checkIn} to ${bookingData.checkOut}`
          : "N/A",
        "MDD12": "N",
        "MDD13": bookingData?.hotelName || "Hotel",
        "MDD14": new Date().toISOString().split('T')[0],
        "MDD15": bookingData?.checkIn || "",
        "MDD16": bookingData?.checkOut || "",
        "MDD17": "Hotel",
        "MDD18": userData?.phone || userData?.email || "",
        "MDD19": userData?.country || "PK",
        "MDD20": "N"
      }
    }
  };

  // Validate critical fields without logging PASSWORD
  const criticalFields = {
    USER_ID: request.USER_ID,
    PASSWORD: request.PASSWORD,
    RETURN_URL: request.RETURN_URL,
    CANCEL_URL: request.CANCEL_URL,
    CHANNEL: request.CHANNEL,
    TYPE_ID: request.TYPE_ID,
    SUBTOTAL: request.ORDER.SUBTOTAL,
    CURRENCY: request.ADDITIONAL_DATA.CURRENCY,
    REFERENCE_NUMBER: request.ADDITIONAL_DATA.REFERENCE_NUMBER
  };

  console.log('📤 HBLPay Request (Critical fields validated):', {
    USER_ID: criticalFields.USER_ID,
    PASSWORD: criticalFields.PASSWORD ? '[REDACTED]' : '[MISSING]',
    RETURN_URL: criticalFields.RETURN_URL,
    CANCEL_URL: criticalFields.CANCEL_URL,
    CHANNEL: criticalFields.CHANNEL,
    TYPE_ID: criticalFields.TYPE_ID,
    SUBTOTAL: criticalFields.SUBTOTAL,
    CURRENCY: criticalFields.CURRENCY,
    REFERENCE_NUMBER: criticalFields.REFERENCE_NUMBER
  });

  const missingFields = Object.entries(criticalFields)
    .filter(([_, value]) => !value || value === '')
    .map(([key, _]) => key);

  if (missingFields.length > 0) {
    throw new Error(`Missing critical HBL fields: ${missingFields.join(', ')}`);
  }

  return request;
};



// Call HBLPay API
const callHBLPayAPI = async (requestData) => {
  const cfg = getHblConfig();
  const apiUrl = cfg.apiUrl;

  if (!cfg.userId || !cfg.password || !cfg.publicKey) {
    throw new Error('HBLPay gateway credentials or public key not configured');
  }
  if (!apiUrl) {
    throw new Error('HBLPay gateway API URL not configured');
  }

  console.log('🔄 Calling HBLPay API:', {
    environment: cfg.isProduction ? 'production' : 'sandbox',
    channel: requestData.CHANNEL,
    amount: requestData.ORDER?.SUBTOTAL,
    orderId: requestData.ADDITIONAL_DATA?.REFERENCE_NUMBER
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), HBL_TIMEOUT);
  try {
    if (!requestData.RETURN_URL || !requestData.CANCEL_URL) {
      throw new Error('RETURN_URL and CANCEL_URL are required but missing');
    }

    const finalRequestData = encryptRequestParameters(requestData, cfg.publicKey);

    const fetchOptions = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'NodeJS-HBLPay-Client/1.0'
      },
      body: JSON.stringify(finalRequestData),
      agent: httpsAgent,
      signal: controller.signal,
      timeout: HBL_TIMEOUT
    };

    const response = await fetch(apiUrl, fetchOptions);
    const responseText = await response.text();

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    let hblResponse;
    try {
      hblResponse = JSON.parse(responseText);
    } catch (parseError) {
      throw new Error('Invalid JSON response from HBLPay');
    }

    console.log('✅ HBLPay Parsed Response:', {
      isSuccess: hblResponse.IsSuccess,
      responseCode: hblResponse.ResponseCode,
      responseMessage: hblResponse.ResponseMessage,
      hasSessionId: !!hblResponse.Data?.SESSION_ID
    });

    return hblResponse;
  } catch (error) {
    console.error('❌ HBLPay API Error:', error.message);
    if (error.message.includes('RETURN_URL')) {
      throw new Error('Payment gateway configuration error: Return URL missing');
    }
    throw new Error(`HBLPay API call failed: ${error.message}`);
  } finally {
    clearTimeout(timeoutId);
  }
};

// Build redirect URL
const buildRedirectUrl = (sessionId) => {
  const cfg = getHblConfig();
  const baseUrl = cfg.redirectUrl || '';
  const encodedSessionId = Buffer.from(sessionId).toString('base64');
  return `${baseUrl}${encodedSessionId}`;
};

// Add validation function
function validateConfiguration() {
  const cfg = getHblConfig();
  const required = {
    HBLPAY_USER_ID: cfg.userId,
    HBLPAY_PASSWORD: cfg.password,
    HBL_API_URL: cfg.apiUrl,
    HBL_REDIRECT_URL: cfg.redirectUrl
  };

  const missing = Object.entries(required)
    .filter(([, value]) => !value)
    .map(([key]) => key);

  return {
    configured: missing.length === 0,
    missing,
    cfg
  };
}

module.exports = {
  HBL_CHANNEL,
  HBL_TYPE_ID,
  HBL_TIMEOUT,
  HBL_RETRY_ATTEMPTS,
  getHblConfig,
  parseGarbledDataNative,
  enhancedDecryptionNative,
  decryptHBLResponseNodeForge,
  parseDecryptedParams,
  generatePaymentId,
  generateOrderId,
  encryptHBLData,
  encryptRequestParameters,
  buildHBLPayRequest,
  callHBLPayAPI,
  validateConfiguration,
};
