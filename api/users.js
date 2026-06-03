const {
    encodeFilter,
    getSessionUser,
    hashPassword,
    json,
    parseBody,
    requireAdmin,
    requireConfig,
    supabaseFetch
} = require("./_supabase");

function publicUser(user){
    return {
        id:user.id,
        username:user.username,
        role:user.role || "user",
        active:user.active !== false
    };
}

module.exports = async function handler(req, res){
    if(!requireConfig(res)) return;

    try{
        const sessionUser = await getSessionUser(req);
        if(!requireAdmin(sessionUser, res)) return;

        if(req.method === "GET"){
            const users = await supabaseFetch("gb_users?select=id,username,role,active&order=username.asc");
            return json(res, 200, {users:users.map(publicUser)});
        }

        if(req.method !== "POST"){
            res.setHeader("Allow", "GET, POST");
            return json(res, 405, {message:"Method not allowed."});
        }

        const body = parseBody(req);
        const action = body.action;
        const username = String(body.username || "").trim();

        if(!username){
            return json(res, 400, {message:"Missing username."});
        }

        if(action === "add"){
            const password = String(body.password || "");
            const role = body.role === "admin" ? "admin" : "user";

            if(!password){
                return json(res, 400, {message:"Missing password."});
            }

            const created = await supabaseFetch("gb_users", {
                method:"POST",
                headers:{Prefer:"return=representation"},
                body:JSON.stringify({
                    username,
                    password_hash:hashPassword(password),
                    role,
                    active:true
                })
            });

            return json(res, 200, {user:publicUser(created[0])});
        }

        const existing = await supabaseFetch(
            `gb_users?username=eq.${encodeFilter(username)}&select=id,username,role,active&limit=1`
        );
        const user = existing[0];

        if(!user){
            return json(res, 404, {message:"User not found."});
        }

        if(action === "toggle"){
            if(user.username === sessionUser.username){
                return json(res, 400, {message:"Cannot disable current login user."});
            }

            const updated = await supabaseFetch(`gb_users?id=eq.${user.id}`, {
                method:"PATCH",
                headers:{Prefer:"return=representation"},
                body:JSON.stringify({active:!(user.active !== false)})
            });

            return json(res, 200, {user:publicUser(updated[0])});
        }

        if(action === "delete"){
            if(user.username === sessionUser.username){
                return json(res, 400, {message:"Cannot delete current login user."});
            }

            await supabaseFetch(`gb_users?id=eq.${user.id}`, {method:"DELETE"});
            return json(res, 200, {ok:true});
        }

        if(action === "changePassword"){
            const password = String(body.password || "");

            if(!password){
                return json(res, 400, {message:"Missing password."});
            }

            await supabaseFetch(`gb_users?id=eq.${user.id}`, {
                method:"PATCH",
                headers:{Prefer:"return=minimal"},
                body:JSON.stringify({password_hash:hashPassword(password)})
            });

            return json(res, 200, {ok:true});
        }

        return json(res, 400, {message:"Unknown user action."});
    }catch(error){
        const status = error.message && error.message.includes("duplicate") ? 409 : 500;
        return json(res, status, {message:error.message || "Users API error."});
    }
};
