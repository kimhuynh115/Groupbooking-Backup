const crypto = require("crypto");

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE;

const HASH_ITERATIONS = 120000;
const SESSION_DAYS = 30;

function isConfigured(){
    return Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
}

function json(res, status, body){
    return res.status(status).json(body);
}

function requireConfig(res){
    if(isConfigured()) return true;
    json(res, 503, {message:"Supabase is not configured."});
    return false;
}

function parseBody(req){
    if(!req.body) return {};
    if(typeof req.body === "string") return JSON.parse(req.body);
    return req.body;
}

function encodeFilter(value){
    return encodeURIComponent(String(value));
}

async function supabaseFetch(path, options = {}){
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
        ...options,
        headers:{
            apikey:SUPABASE_SERVICE_ROLE_KEY,
            Authorization:`Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
            "Content-Type":"application/json",
            ...(options.headers || {})
        }
    });

    const text = await response.text();
    const data = text ? JSON.parse(text) : null;

    if(!response.ok){
        const message = data && (data.message || data.details || data.hint);
        throw new Error(message || `Supabase request failed: ${response.status}`);
    }

    return data;
}

function hashPassword(password){
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.pbkdf2Sync(String(password), salt, HASH_ITERATIONS, 32, "sha256").toString("hex");

    return `pbkdf2_sha256$${HASH_ITERATIONS}$${salt}$${hash}`;
}

function verifyPassword(password, storedHash){
    const [algorithm, iterations, salt, expectedHash] = String(storedHash || "").split("$");
    if(algorithm !== "pbkdf2_sha256" || !iterations || !salt || !expectedHash) return false;

    const actualHash = crypto
        .pbkdf2Sync(String(password), salt, Number(iterations), 32, "sha256")
        .toString("hex");

    return crypto.timingSafeEqual(Buffer.from(actualHash, "hex"), Buffer.from(expectedHash, "hex"));
}

function hashToken(token){
    return crypto.createHash("sha256").update(token).digest("hex");
}

function getBearerToken(req){
    const header = req.headers.authorization || req.headers.Authorization || "";
    if(!header.startsWith("Bearer ")) return "";
    return header.slice("Bearer ".length).trim();
}

async function ensureDefaultAdmin(){
    const existing = await supabaseFetch("gb_users?select=id&limit=1");
    if(existing.length) return;

    await supabaseFetch("gb_users", {
        method:"POST",
        headers:{Prefer:"return=minimal"},
        body:JSON.stringify({
            username:"admin",
            password_hash:hashPassword("123456"),
            role:"admin",
            active:true
        })
    });
}

async function createSession(userId){
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();

    await supabaseFetch("gb_sessions", {
        method:"POST",
        headers:{Prefer:"return=minimal"},
        body:JSON.stringify({
            token_hash:hashToken(token),
            user_id:userId,
            expires_at:expiresAt
        })
    });

    return token;
}

async function getSessionUser(req){
    const token = getBearerToken(req);
    if(!token) return null;

    const tokenHash = hashToken(token);
    const sessions = await supabaseFetch(
        `gb_sessions?token_hash=eq.${encodeFilter(tokenHash)}&expires_at=gt.${encodeFilter(new Date().toISOString())}&select=token_hash,user_id,gb_users(id,username,role,active)`
    );

    if(!sessions.length || !sessions[0].gb_users || sessions[0].gb_users.active === false) return null;

    return sessions[0].gb_users;
}

function requireUser(user, res){
    if(user) return true;
    json(res, 401, {message:"Login required."});
    return false;
}

function requireAdmin(user, res){
    if(requireUser(user, res) && user.role === "admin") return true;
    json(res, 403, {message:"Admin only."});
    return false;
}

module.exports = {
    encodeFilter,
    getBearerToken,
    getSessionUser,
    hashPassword,
    hashToken,
    isConfigured,
    json,
    parseBody,
    requireAdmin,
    requireConfig,
    requireUser,
    supabaseFetch,
    verifyPassword,
    ensureDefaultAdmin,
    createSession
};
