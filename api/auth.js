const {
    createSession,
    encodeFilter,
    ensureDefaultAdmin,
    getBearerToken,
    getSessionUser,
    hashToken,
    json,
    parseBody,
    requireConfig,
    supabaseFetch,
    verifyPassword
} = require("./_supabase");

function publicUser(user){
    return {
        username:user.username,
        role:user.role || "user",
        active:user.active !== false
    };
}

module.exports = async function handler(req, res){
    if(!requireConfig(res)) return;

    let body = {};
    try{
        body = parseBody(req);
    }catch(error){
        return json(res, 400, {message:"Invalid JSON body."});
    }

    const action = body.action || req.query.action;

    try{
        if(req.method === "POST" && action === "login"){
            await ensureDefaultAdmin();

            const username = String(body.username || "").trim();
            const password = String(body.password || "");

            if(!username || !password){
                return json(res, 400, {message:"Missing username or password."});
            }

            const users = await supabaseFetch(
                `gb_users?username=eq.${encodeFilter(username)}&select=id,username,password_hash,role,active&limit=1`
            );
            const user = users[0];

            if(!user || user.active === false || !verifyPassword(password, user.password_hash)){
                return json(res, 401, {message:"Sai Username hoặc Password"});
            }

            const token = await createSession(user.id);

            return json(res, 200, {
                token,
                user:publicUser(user)
            });
        }

        if(req.method === "GET" || (req.method === "POST" && action === "session")){
            const user = await getSessionUser(req);
            if(!user) return json(res, 401, {message:"Invalid session."});

            return json(res, 200, {user:publicUser(user)});
        }

        if(req.method === "POST" && action === "logout"){
            const token = getBearerToken(req);
            if(token){
                await supabaseFetch(`gb_sessions?token_hash=eq.${encodeFilter(hashToken(token))}`, {
                    method:"DELETE"
                });
            }

            return json(res, 200, {ok:true});
        }

        res.setHeader("Allow", "GET, POST");
        return json(res, 405, {message:"Method not allowed."});
    }catch(error){
        return json(res, 500, {message:error.message || "Auth API error."});
    }
};
