const TELEGRAM_API_BASE = "https://api.telegram.org";

function parseBody(req){
    if(!req.body) return {};
    if(typeof req.body === "string") return JSON.parse(req.body);
    return req.body;
}

function limitText(text, maxLength){
    if(text.length <= maxLength) return text;
    return `${text.slice(0, maxLength - 20)}\n...trimmed`;
}

module.exports = async function handler(req, res){
    if(req.method !== "POST"){
        res.setHeader("Allow", "POST");
        return res.status(405).json({message:"Method not allowed."});
    }

    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;

    if(!token || !chatId){
        return res.status(503).json({message:"Telegram is not configured."});
    }

    let body;
    try{
        body = parseBody(req);
    }catch(error){
        return res.status(400).json({message:"Invalid JSON body."});
    }

    const requestNo = String(body.requestNo || "N/A");
    const user = String(body.user || "Unknown");
    const datetime = String(body.datetime || new Date().toLocaleString("vi-VN", {timeZone:"Asia/Ho_Chi_Minh"}));
    const resultText = String(body.text || "").trim();

    if(!resultText){
        return res.status(400).json({message:"Missing result text."});
    }

    const message = limitText(
`GroupBooking OCR Request
Request No: ${requestNo}
Created By: ${user}
Created At: ${datetime}

${resultText}`,
        3900
    );

    const telegramResponse = await fetch(`${TELEGRAM_API_BASE}/bot${token}/sendMessage`, {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
            chat_id:chatId,
            text:message,
            disable_web_page_preview:true
        })
    });

    const data = await telegramResponse.json().catch(() => ({}));

    if(!telegramResponse.ok || !data.ok){
        return res.status(502).json({
            message:data.description || "Telegram API error."
        });
    }

    return res.status(200).json({ok:true});
};
