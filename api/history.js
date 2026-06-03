const {
    getSessionUser,
    json,
    parseBody,
    requireConfig,
    requireUser,
    supabaseFetch
} = require("./_supabase");

function toClient(row){
    return {
        id:row.id,
        requestNo:row.request_no || "",
        datetime:row.datetime_text || row.created_at || "",
        user:row.created_by || "",
        flight1:row.flight1 || "",
        flight2:row.flight2 || "",
        currency1:row.currency1 || "VND",
        currency2:row.currency2 || row.currency1 || "VND",
        pax:Number(row.pax || 0),
        owAvg:Number(row.ow_avg || 0),
        rtAvg:Number(row.rt_avg || 0),
        roundTripAvg:Number(row.round_trip_avg || 0),
        owSelectedClass:row.ow_selected_class || "",
        owSelectedFare:Number(row.ow_selected_fare || 0),
        rtSelectedClass:row.rt_selected_class || "",
        rtSelectedFare:Number(row.rt_selected_fare || 0),
        selectedRoundTripFare:Number(row.selected_round_trip_fare || 0),
        ocrText1:row.ocr_text1 || "",
        ocrText2:row.ocr_text2 || ""
    };
}

function isMissingCurrencyColumn(error){
    const message = String(error && error.message || "");
    return message.includes("currency1") || message.includes("currency2");
}

module.exports = async function handler(req, res){
    if(!requireConfig(res)) return;

    try{
        const sessionUser = await getSessionUser(req);
        if(!requireUser(sessionUser, res)) return;

        if(req.method === "GET"){
            const rows = await supabaseFetch(
                "gb_ocr_requests?select=*&order=id.desc&limit=1000"
            );

            return json(res, 200, {history:rows.map(toClient)});
        }

        if(req.method !== "POST"){
            res.setHeader("Allow", "GET, POST");
            return json(res, 405, {message:"Method not allowed."});
        }

        const body = parseBody(req);
        const payload = {
                user_id:sessionUser.id,
                created_by:sessionUser.username,
                datetime_text:String(body.datetime || ""),
                flight1:String(body.flight1 || ""),
                flight2:String(body.flight2 || ""),
                currency1:String(body.currency1 || "VND").toUpperCase(),
                currency2:String(body.currency2 || body.currency1 || "VND").toUpperCase(),
                pax:Number(body.pax || 0),
                ow_avg:Number(body.owAvg || 0),
                rt_avg:Number(body.rtAvg || 0),
                round_trip_avg:Number(body.roundTripAvg || 0),
                ow_selected_class:String(body.owSelectedClass || ""),
                ow_selected_fare:Number(body.owSelectedFare || 0),
                rt_selected_class:String(body.rtSelectedClass || ""),
                rt_selected_fare:Number(body.rtSelectedFare || 0),
                selected_round_trip_fare:Number(body.selectedRoundTripFare || 0),
                ocr_text1:String(body.ocrText1 || ""),
                ocr_text2:String(body.ocrText2 || "")
        };

        let inserted;
        let usedCurrencyFallback = false;

        try{
            inserted = await supabaseFetch("gb_ocr_requests", {
                method:"POST",
                headers:{Prefer:"return=representation"},
                body:JSON.stringify(payload)
            });
        }catch(error){
            if(!isMissingCurrencyColumn(error)) throw error;

            usedCurrencyFallback = true;
            delete payload.currency1;
            delete payload.currency2;

            inserted = await supabaseFetch("gb_ocr_requests", {
                method:"POST",
                headers:{Prefer:"return=representation"},
                body:JSON.stringify(payload)
            });
        }

        const id = inserted[0].id;
        const requestNo = `GPR-OCR-${String(id).padStart(6, "0")}`;

        const updated = await supabaseFetch(`gb_ocr_requests?id=eq.${id}`, {
            method:"PATCH",
            headers:{Prefer:"return=representation"},
            body:JSON.stringify({request_no:requestNo})
        });

        const record = toClient(updated[0]);

        if(usedCurrencyFallback){
            record.currency1 = String(body.currency1 || "VND").toUpperCase();
            record.currency2 = String(body.currency2 || body.currency1 || "VND").toUpperCase();
        }

        return json(res, 200, {record});
    }catch(error){
        return json(res, 500, {message:error.message || "History API error."});
    }
};
