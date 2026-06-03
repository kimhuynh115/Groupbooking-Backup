const FARE_ORDER = ["E1_ECO","A1_ECO","Z1_ECO","W1_ECO","U1_ECO","J1_ECO","I1_ECO","B1_ECO","H1_ECO","K1_ECO","L1_ECO","M1_ECO","N1_ECO","O1_ECO","Q1_ECO","S1_ECO","T1_ECO","R1_ECO"];
const FARE_CLASS_LETTERS = FARE_ORDER.map(code => code[0]).join("");
const MAX_SEAT_AVAILABILITY = 388;

const AIRPORT_CODE_FIXES = {
    "1CN":"ICN",
    "ICM":"ICN",
    "I0N":"ICN",
    "ION":"ICN",
    "LCN":"ICN",
    "LON":"ICN",
    "0AD":"DAD",
    "OAD":"DAD",
    "DAO":"DAD",
    "D4D":"DAD",
    "HEG":"HKG",
    "HRG":"HKG"
};

const KNOWN_CURRENCIES = ["EUR","VND","USD","THB","SGD","INR","AUD","CNY","JPY","TWD","KRW","MYR","HKD","IDR"];

const STORAGE_USERS = "vjFareUsers";
const STORAGE_CURRENT_USER = "vjFareCurrentUser";
const STORAGE_HISTORY = "vjFareHistory";
const STORAGE_REQUEST_SEQUENCE = "vjFareRequestSequence";
const STORAGE_SESSION = "vjFareSession";

let currentUser = "";
let currentRole = "user";
let legAverage = {1:0, 2:0};
let legTotal = {1:0, 2:0};
let legRoute = {1:"", 2:""};
let legCurrency = {1:"", 2:""};
let legOCR = {1:"", 2:""};
let legRows = {1:[], 2:[]};
let selectedFare = {1:null, 2:null};
let lastSavedSignature = "";
let currentRequestNo = "";
let historyCache = null;
let usersCache = null;
let historyPage = 1;

const CURRENCY_MISMATCH_TEXT = "Currency mismatch - cannot calculate";

document.addEventListener("DOMContentLoaded", async function(){
    initDefaultUsers();
    await autoLoginIfNeeded();
    renderUsers();
    renderHistory();
});

function initDefaultUsers(){
    if(!localStorage.getItem(STORAGE_USERS)){
        localStorage.setItem(STORAGE_USERS, JSON.stringify([{username:"admin",password:"123456",role:"admin",active:true}]));
    }
}

function getUsers(){ return JSON.parse(localStorage.getItem(STORAGE_USERS) || "[]"); }
function setUsers(users){ localStorage.setItem(STORAGE_USERS, JSON.stringify(users)); }

function getSessionToken(){
    return localStorage.getItem(STORAGE_SESSION) || "";
}

function setSessionToken(token){
    if(token) localStorage.setItem(STORAGE_SESSION, token);
    else localStorage.removeItem(STORAGE_SESSION);
}

async function apiRequest(url, options){
    const token = getSessionToken();
    const response = await fetch(url, {
        ...options,
        headers:{
            "Content-Type":"application/json",
            ...(token ? {Authorization:`Bearer ${token}`} : {}),
            ...(options && options.headers ? options.headers : {})
        }
    });

    const data = await response.json().catch(() => ({}));

    if(!response.ok){
        const error = new Error(data.message || "API request failed.");
        error.status = response.status;
        throw error;
    }

    return data;
}

function isSupabaseMissing(error){
    return error && error.status === 503;
}

async function loginLocal(){
    const user = document.getElementById("username").value.trim();
    const pass = document.getElementById("password").value.trim();

    try{
        const data = await apiRequest("/api/auth", {
            method:"POST",
            body:JSON.stringify({action:"login", username:user, password:pass})
        });

        setSessionToken(data.token);
        currentUser = data.user.username;
        currentRole = data.user.role || "user";
        localStorage.setItem(STORAGE_CURRENT_USER, JSON.stringify({username:currentUser,role:currentRole}));
        showApp();
        return;
    }catch(error){
        if(!isSupabaseMissing(error)){
            document.getElementById("loginMessage").innerText = error.message || "Sai Username hoặc Password";
            return;
        }
    }

    const found = getUsers().find(u => u.username === user && u.password === pass && u.active !== false);

    if(!found){
        document.getElementById("loginMessage").innerText = "Sai Username hoặc Password";
        return;
    }

    currentUser = found.username;
    currentRole = found.role || "user";
    localStorage.setItem(STORAGE_CURRENT_USER, JSON.stringify({username:currentUser,role:currentRole}));
    showApp();
}

async function autoLoginIfNeeded(){
    if(getSessionToken()){
        try{
            const data = await apiRequest("/api/auth", {method:"GET"});
            currentUser = data.user.username;
            currentRole = data.user.role || "user";
            localStorage.setItem(STORAGE_CURRENT_USER, JSON.stringify({username:currentUser,role:currentRole}));
            showApp();
            return;
        }catch(error){
            if(!isSupabaseMissing(error)){
                setSessionToken("");
                localStorage.removeItem(STORAGE_CURRENT_USER);
                return;
            }
        }
    }

    const saved = localStorage.getItem(STORAGE_CURRENT_USER);
    if(!saved) return;

    try{
        const obj = JSON.parse(saved);
        const found = getUsers().find(u => u.username === obj.username && u.active !== false);
        if(found){
            currentUser = found.username;
            currentRole = found.role || "user";
            showApp();
        }
    }catch(e){}
}

function showApp(){
    document.getElementById("loginBox").style.display = "none";
    document.getElementById("appArea").style.display = "block";
    document.getElementById("currentUserLabel").innerText = `${currentUser} (${currentRole})`;
    document.getElementById("usersTabBtn").style.display = currentRole === "admin" ? "inline-block" : "none";
    showTab("ocrTab");
    renderUsers();
    renderHistory();
}

async function logoutLocal(){
    try{
        if(getSessionToken()){
            await apiRequest("/api/auth", {
                method:"POST",
                body:JSON.stringify({action:"logout"})
            });
        }
    }catch(error){}

    setSessionToken("");
    localStorage.removeItem(STORAGE_CURRENT_USER);
    location.reload();
}

function showTab(tabId){
    document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
    document.getElementById(tabId).classList.add("active");
    if(tabId === "historyTab") renderHistory();
    if(tabId === "usersTab") renderUsers();
}

async function addUser(){
    if(currentRole !== "admin"){ alert("Only admin can add user."); return; }

    const username = document.getElementById("newUsername").value.trim();
    const password = document.getElementById("newPassword").value.trim();
    const role = document.getElementById("newRole").value;

    if(!username || !password){ alert("Input username and password."); return; }

    try{
        await apiRequest("/api/users", {
            method:"POST",
            body:JSON.stringify({action:"add", username, password, role})
        });

        document.getElementById("newUsername").value = "";
        document.getElementById("newPassword").value = "";
        renderUsers();
        return;
    }catch(error){
        if(!isSupabaseMissing(error)){
            alert(error.message || "Cannot add user.");
            return;
        }
    }

    const users = getUsers();
    if(users.some(u => u.username === username)){ alert("User already exists."); return; }

    users.push({username,password,role,active:true});
    setUsers(users);

    document.getElementById("newUsername").value = "";
    document.getElementById("newPassword").value = "";
    renderUsers();
}

async function deleteUser(username){
    if(currentRole !== "admin"){ alert("Only admin can delete user."); return; }
    if(username === currentUser){ alert("Cannot delete current login user."); return; }
    if(!confirm("Delete user " + username + "?")) return;

    try{
        await apiRequest("/api/users", {
            method:"POST",
            body:JSON.stringify({action:"delete", username})
        });
        renderUsers();
        return;
    }catch(error){
        if(!isSupabaseMissing(error)){
            alert(error.message || "Cannot delete user.");
            return;
        }
    }

    setUsers(getUsers().filter(u => u.username !== username));
    renderUsers();
}

async function toggleUser(username){
    if(currentRole !== "admin") return;

    try{
        await apiRequest("/api/users", {
            method:"POST",
            body:JSON.stringify({action:"toggle", username})
        });
        renderUsers();
        return;
    }catch(error){
        if(!isSupabaseMissing(error)){
            alert(error.message || "Cannot update user.");
            return;
        }
    }

    const users = getUsers();
    const user = users.find(u => u.username === username);

    if(user) user.active = user.active === false ? true : false;

    setUsers(users);
    renderUsers();
}

async function changePassword(){
    if(currentRole !== "admin"){ alert("Only admin can change password."); return; }

    const username = document.getElementById("changeUser").value.trim();
    const password = document.getElementById("changePassword").value.trim();

    if(!username || !password){ alert("Input username and new password."); return; }

    try{
        await apiRequest("/api/users", {
            method:"POST",
            body:JSON.stringify({action:"changePassword", username, password})
        });

        document.getElementById("changeUser").value = "";
        document.getElementById("changePassword").value = "";
        alert("Password changed.");
        renderUsers();
        return;
    }catch(error){
        if(!isSupabaseMissing(error)){
            alert(error.message || "Cannot change password.");
            return;
        }
    }

    const users = getUsers();
    const user = users.find(u => u.username === username);

    if(!user){ alert("User not found."); return; }

    user.password = password;
    setUsers(users);

    document.getElementById("changeUser").value = "";
    document.getElementById("changePassword").value = "";

    alert("Password changed.");
    renderUsers();
}

async function renderUsers(){
    const table = document.getElementById("usersTable");
    if(!table) return;

    if(currentRole === "admin"){
        try{
            const data = await apiRequest("/api/users", {method:"GET"});
            usersCache = data.users || [];
        }catch(error){
            if(!isSupabaseMissing(error)){
                table.innerHTML = `<tr><th>User Management</th></tr><tr><td>${escapeHtml(error.message || "Cannot load users.")}</td></tr>`;
                return;
            }
            usersCache = null;
        }
    }

    const users = usersCache || getUsers();
    let html = `<tr><th>Username</th><th>Role</th><th>Active</th><th>Action</th></tr>`;

    users.forEach(u => {
        html += `<tr>
            <td>${escapeHtml(u.username)}</td>
            <td>${escapeHtml(u.role || "user")}</td>
            <td>${u.active === false ? "N" : "Y"}</td>
            <td>
                <button onclick="toggleUser('${escapeAttr(u.username)}')">${u.active === false ? "Enable" : "Disable"}</button>
                <button class="danger" onclick="deleteUser('${escapeAttr(u.username)}')">Delete</button>
            </td>
        </tr>`;
    });

    table.innerHTML = html;
}

function normalizeCurrency(currency){
    return String(currency || "VND").toUpperCase();
}

function getCurrencyInput(){
    const input = document.getElementById("currencyInput");
    return input ? input.value.trim().toUpperCase() : "";
}

function requireSelectedCurrency(){
    const input = document.getElementById("currencyInput");
    const currency = getCurrencyInput();

    if(input) input.value = currency;

    if(!currency){
        alert("Currency is required. Please choose a currency before OCR.");
        if(input) input.focus();
        return "";
    }

    if(!KNOWN_CURRENCIES.includes(currency)){
        alert(`Invalid currency: ${currency}. Please choose one of: ${KNOWN_CURRENCIES.join(", ")}`);
        if(input) input.focus();
        return "";
    }

    return currency;
}

function getLegCurrency(legNo){
    return normalizeCurrency(legCurrency[legNo]);
}

function canCombineCurrencies(currency1, currency2){
    return normalizeCurrency(currency1) === normalizeCurrency(currency2);
}

function formatAmount(value, currency){
    const amount = Number(value || 0);
    const code = normalizeCurrency(currency);

    if(code !== "VND"){
        return amount.toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:2});
    }

    return Math.round(amount).toLocaleString("en-US", {maximumFractionDigits:0});
}

function money(value, currency){
    const code = normalizeCurrency(currency);
    return `${formatAmount(value, code)} ${code}`;
}

function recordAmount(value, currency){
    const amount = Number(value || 0);
    return normalizeCurrency(currency) === "VND" ? Math.round(amount) : Number(amount.toFixed(2));
}

function combinedMoney(value1, currency1, value2, currency2){
    const code1 = normalizeCurrency(currency1);
    const code2 = normalizeCurrency(currency2);

    if(code1 === code2){
        return money(Number(value1 || 0) + Number(value2 || 0), code1);
    }

    return CURRENCY_MISMATCH_TEXT;
}

function parseMoney(value){
    return Number(String(value).replace(/,/g,""));
}

function normalizeLine(line){
    return line.replace(/\s+/g," ")
        .replace(/EY ECO/gi,"E1_ECO")
        .replace(/E¥ ECO/gi,"E1_ECO")
        .replace(/\bJ[VW][\]1IlL|!]?\s*_?\s*ECO\b/gi,"W1_ECO")
        .replace(/\bJU[\]1IlL|!]?\s*_?\s*ECO\b/gi,"U1_ECO")
        .replace(/\bJH[\]1IlL|!]?\s*_?\s*ECO\b/gi,"H1_ECO")
        .replace(/Wi_ECO/gi,"W1_ECO")
        .replace(/Wl_ECO/gi,"W1_ECO")
        .replace(/IA1_ECO/gi,"A1_ECO")
        .replace(/Z1_FCO/gi,"Z1_ECO")
        .replace(/L1_FCO/gi,"L1_ECO")
        .replace(/B1_EC0/gi,"B1_ECO")
        .replace(/H1_EC0/gi,"H1_ECO")
        .replace(/J1_EC0/gi,"J1_ECO")
        .replace(/I1_EC0/gi,"I1_ECO")
        .replace(/K1_EC0/gi,"K1_ECO")
        .replace(/L1_EC0/gi,"L1_ECO")
        .replace(/M1_EC0/gi,"M1_ECO")
        .replace(/N1_EC0/gi,"N1_ECO")
        .replace(/Q1_EC0/gi,"Q1_ECO")
        .replace(/\b8[\]1IlL|!]\s*_?\s*ECO\b/gi,"B1_ECO")
        .replace(/\b2[\]1IlL|!]\s*_?\s*ECO\b/gi,"Z1_ECO")
        .replace(/\b0[\]1IlL|!]\s*_?\s*ECO\b/gi,"O1_ECO")
        .replace(/\b5[\]1IlL|!]\s*_?\s*ECO\b/gi,"S1_ECO")
        .replace(/\b7[\]1IlL|!]\s*_?\s*ECO\b/gi,"J1_ECO")
        .replace(/\b([EAZWUJIBHKLMNOQSTR])[\]IlL|!]\s*_?\s*ECO\b/gi, function(_, letter){ return letter.toUpperCase() + "1_ECO"; })
        .replace(/\b([EAZWUJIBHKLMNOQSTR])1\s+ECO\b/gi, function(_, letter){ return letter.toUpperCase() + "1_ECO"; })
        .replace(/l1_ECO/g,"I1_ECO")
        .replace(/11_ECO/gi,"I1_ECO")
        .replace(/©/g,"0")
        .replace(/7\.,/g,"7,")
        .trim();
}

function extractFareClass(line){
    const normalized = normalizeLine(line).toUpperCase();
    const directMatch = normalized.match(new RegExp(`\\b[A-Z]?([${FARE_CLASS_LETTERS}])\\s*1\\s*_?\\s*ECO\\b`, "i"));
    if(!directMatch) return "";

    const fareClass = `${directMatch[1].toUpperCase()}1_ECO`;
    return FARE_ORDER.includes(fareClass) ? fareClass : "";
}

function extractCurrency(text){
    const normalized = String(text || "").toUpperCase().replace(/\s+/g," ");
    const totalCostMatch = normalized.match(/TOTAL\s*COST\s*[:\-]?\s*(.{0,80})/);
    let searchText = totalCostMatch ? totalCostMatch[1] : normalized;
    searchText = searchText
        .split(/\b(?:INCLUDES?|CHARGES?|TAXES?|PASSENGERS?|LEGS?|DATE|DEPARTURE|ARRIVAL|FARES?)\b/)[0]
        .split(/\b\d{1,2}\s+[A-Z]{3}\s+\d{4}\b/)[0]
        .slice(0, 40);

    for(const code of KNOWN_CURRENCIES){
        const spacedCode = new RegExp(`\\b${code.split("").join("\\s*")}\\b`, "i");
        if(spacedCode.test(searchText)) return code;
    }

    if(/\bT\s*W\b/.test(searchText)) return "TWD";
    if(/\b[O0Q]\s*N\s*Y\b/.test(searchText)) return "CNY";

    return "";
}

function cleanRouteCandidate(line){
    return String(line || "")
        .replace(/[–—]/g,"-")
        .replace(/\s+/g," ")
        .trim()
        .replace(/\s+\d+(?:,\d{3})*(?:\.\d{2})\s*$/,"")
        .replace(/\s*-\s*/g," - ")
        .replace(/\s+/g," ")
        .trim();
}

function extractRouteCore(route){
    let cleaned = String(route || "")
        .replace(/\b[DO](?=\d\s+[A-Z]{3}\s+\d{4})/i,"0")
        .replace(/\s*-\s*/g," - ")
        .replace(/\s+/g," ")
        .trim();
    const routeMatch = cleaned.match(/\b([0-9]{1,2}\s+[A-Z]{3}\s+\d{4}\s+\d{1,2}:\d{2}\s*-\s*[A-Z0-9]{3}\s+\d{1,2}:\d{2}\s*-\s*[A-Z0-9]{3})\b/i);
    if(routeMatch) return routeMatch[1].replace(/\s*-\s*/g," - ").replace(/\s+/g," ").trim();

    return cleaned.replace(/\s+\d+(?:,\d{3})*(?:\.\d{2})\S*.*$/,"").trim();
}

function normalizeRouteAirportCodes(route){
    return String(route || "").replace(/\b[A-Z0-9]{3}\b/g, function(code){
        return AIRPORT_CODE_FIXES[code] || code;
    });
}

function extractRoutesFromText(text){
    const routes = [];
    const lines = String(text || "").split(/\n/);

    for(let line of lines){
        line = cleanRouteCandidate(line);
        line = normalizeRouteAirportCodes(line);
        line = extractRouteCore(line);

        const timeCount = (line.match(/\b\d{1,2}:\d{2}\b/g) || []).length;
        const airportCount = (line.match(/\b[A-Z]{3}\b/g) || []).length;

        if(timeCount >= 2 && airportCount >= 2){
            routes.push(line);
        }
    }

    return routes;
}

function extractRoute(text){
    const routes = extractRoutesFromText(text);
    return routes.length ? routes.join("\n") : "Flight info not found";
}

function loadImageFromFile(file){
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const image = new Image();

        image.onload = function(){
            URL.revokeObjectURL(url);
            resolve(image);
        };

        image.onerror = function(){
            URL.revokeObjectURL(url);
            reject(new Error("Cannot read image."));
        };

        image.src = url;
    });
}

function canvasToBlob(canvas){
    return new Promise(resolve => canvas.toBlob(resolve, "image/png"));
}

async function extractCurrencyFromImage(file){
    try{
        const image = await loadImageFromFile(file);
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");

        canvas.width = image.naturalWidth || image.width;
        canvas.height = image.naturalHeight || image.height;
        ctx.drawImage(image, 0, 0);

        const cropAreas = [
            {x:0.52, y:0, width:0.48, height:0.16},
            {x:0.40, y:0, width:0.60, height:0.20}
        ];

        for(const area of cropAreas){
            const scale = 4;
            const sx = Math.floor(canvas.width * area.x);
            const sy = Math.floor(canvas.height * area.y);
            const sw = Math.min(canvas.width - sx, Math.floor(canvas.width * area.width));
            const sh = Math.min(canvas.height - sy, Math.floor(canvas.height * area.height));
            if(sw <= 0 || sh <= 0) continue;

            const crop = document.createElement("canvas");
            const cropCtx = crop.getContext("2d");
            crop.width = sw * scale;
            crop.height = sh * scale;
            cropCtx.imageSmoothingEnabled = false;
            cropCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, crop.width, crop.height);

            const imageData = cropCtx.getImageData(0, 0, crop.width, crop.height);
            const data = imageData.data;

            for(let i = 0; i < data.length; i += 4){
                const r = data[i];
                const g = data[i + 1];
                const b = data[i + 2];
                const isBlueText = b > 115 && g > 35 && r < 170 && b > r + 30 && b >= g + 5;
                const isDarkText = r < 90 && g < 90 && b < 120;
                const value = (isBlueText || isDarkText) ? 0 : 255;

                data[i] = value;
                data[i + 1] = value;
                data[i + 2] = value;
                data[i + 3] = 255;
            }

            cropCtx.putImageData(imageData, 0, 0);

            const blob = await canvasToBlob(crop);
            if(!blob) continue;

            const result = await Tesseract.recognize(blob, "eng", {
                preserve_interword_spaces:"1",
                tessedit_char_whitelist:"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz: .",
                tessedit_pageseg_mode:"6"
            });
            const currency = extractCurrency(result.data.text);
            if(currency) return currency;
        }
    }catch(error){
        console.warn("Currency area detection failed:", error);
    }

    return "";
}

function findBlueHighlightBand(canvas, ctx){
    const width = canvas.width;
    const height = canvas.height;
    const yStart = Math.floor(height * 0.08);
    const yEnd = Math.floor(height * 0.45);
    const xStart = 0;
    const xEnd = Math.min(width, Math.floor(width * 0.55));
    const scanWidth = xEnd - xStart;
    const scanHeight = yEnd - yStart;

    if(scanWidth <= 0 || scanHeight <= 0) return null;

    const data = ctx.getImageData(xStart, yStart, scanWidth, scanHeight).data;
    const scores = Array(scanHeight).fill(0);
    const step = 3;

    for(let y = 0; y < scanHeight; y += step){
        let rowScore = 0;

        for(let x = 0; x < scanWidth; x += step){
            const index = (y * scanWidth + x) * 4;
            const r = data[index];
            const g = data[index + 1];
            const b = data[index + 2];

            if(b > 145 && g > 80 && r < 135 && b > r + 45 && b >= g + 10){
                rowScore++;
            }
        }

        for(let fillY = y; fillY < Math.min(y + step, scanHeight); fillY++){
            scores[fillY] = rowScore;
        }
    }

    const threshold = Math.max(12, Math.floor(scanWidth / 45));
    let best = null;
    let current = null;

    scores.forEach((score, index) => {
        if(score >= threshold){
            if(!current) current = {start:index, end:index, score:0};
            current.end = index;
            current.score += score;
            return;
        }

        if(current && (!best || current.score > best.score)) best = current;
        current = null;
    });

    if(current && (!best || current.score > best.score)) best = current;
    if(!best || best.end - best.start < 8) return null;

    const top = Math.max(0, yStart + best.start - 10);
    const bottom = Math.min(height, yStart + best.end + 14);

    return {
        x:0,
        y:top,
        width:xEnd,
        height:bottom - top
    };
}

async function extractHighlightedRouteFromImage(file){
    try{
        const image = await loadImageFromFile(file);
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");

        canvas.width = image.naturalWidth || image.width;
        canvas.height = image.naturalHeight || image.height;
        ctx.drawImage(image, 0, 0);

        const band = findBlueHighlightBand(canvas, ctx);
        if(!band) return "";

        const scale = 2;
        const crop = document.createElement("canvas");
        const cropCtx = crop.getContext("2d");

        crop.width = band.width * scale;
        crop.height = band.height * scale;
        cropCtx.imageSmoothingEnabled = false;
        cropCtx.drawImage(
            canvas,
            band.x,
            band.y,
            band.width,
            band.height,
            0,
            0,
            crop.width,
            crop.height
        );

        const imageData = cropCtx.getImageData(0, 0, crop.width, crop.height);
        const data = imageData.data;

        for(let i = 0; i < data.length; i += 4){
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const isLightText = r > 165 && g > 165 && b > 165;
            const value = isLightText ? 0 : 255;

            data[i] = value;
            data[i + 1] = value;
            data[i + 2] = value;
            data[i + 3] = 255;
        }

        cropCtx.putImageData(imageData, 0, 0);

        const blob = await canvasToBlob(crop);
        if(!blob) return "";

        const result = await Tesseract.recognize(blob, "eng", {
            preserve_interword_spaces:"1",
            tessedit_char_whitelist:"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz:-. ",
            tessedit_pageseg_mode:"7"
        });
        const routes = extractRoutesFromText(result.data.text);

        return routes[0] || "";
    }catch(error){
        console.warn("Highlighted leg detection failed:", error);
        return "";
    }
}

function extractRows(text){
    const rows = [];
    const lines = text.split(/\n/);

    for(let line of lines){
        line = normalizeLine(line);

        const fareClass = extractFareClass(line);
        if(!fareClass) continue;

        const classIndex = line.toUpperCase().indexOf(fareClass);
        const searchable = classIndex >= 0 ? line.substring(classIndex + fareClass.length) : line;
        const rowMatch = searchable.match(/\b(\d+(?:,\d{3})*(?:\.\d{2}))\s+(\d{1,3})\b/);
        if(!rowMatch) continue;

        const availability = Number(rowMatch[2]);
        if(availability <= 0 || availability > MAX_SEAT_AVAILABILITY) continue;

        rows.push({fareClass,fare:parseMoney(rowMatch[1]),availability});
    }

    const clean = {};
    rows.forEach(r => clean[r.fareClass] = r);

    return Object.values(clean).sort((a,b) => a.fare - b.fare);
}

function calculateFromRows(rows, paxNeeded){
    let previousAvailability = 0;
    let remaining = paxNeeded;
    let total = 0;
    const detail = [];

    for(const row of rows){
        const bucketSeats = Math.max(0, row.availability - previousAvailability);
        previousAvailability = row.availability;

        const paxUsed = Math.min(remaining, bucketSeats);
        const amount = paxUsed * row.fare;

        detail.push({fareClass:row.fareClass,fare:row.fare,availability:row.availability,bucketSeats,paxUsed,amount});

        total += amount;
        remaining -= paxUsed;

        if(remaining <= 0) break;
    }

    const usedPax = paxNeeded - remaining;

    return {detail,average: usedPax > 0 ? total / usedPax : 0,total,usedPax,remaining};
}

function renderParsedTable(tableId, rows, currency){
    let html = `<tr><th>Fare Class</th><th>Fare</th><th>Availability</th></tr>`;

    rows.forEach(r => {
        html += `<tr><td>${r.fareClass}</td><td>${money(r.fare, currency)}</td><td>${r.availability}</td></tr>`;
    });

    document.getElementById(tableId).innerHTML = html;
}

function renderResult(tableId, summaryId, result, legNo){
    const currency = getLegCurrency(legNo);
    let html = `<tr><th>Fare Class</th><th>Fare</th><th>Avail</th><th>Bucket</th><th>Pax Used</th><th>Amount</th></tr>`;

    result.detail.forEach(r => {
        html += `<tr class="${r.paxUsed===0 ? "zero" : ""}">
            <td>${r.fareClass}</td><td>${money(r.fare, currency)}</td><td>${r.availability}</td><td>${r.bucketSeats}</td><td>${r.paxUsed}</td><td>${money(r.amount, currency)}</td>
        </tr>`;
    });

    html += `<tr><th>Total</th><th></th><th></th><th></th><th>${result.usedPax}</th><th>${money(result.total, currency)}</th></tr>`;

    if(result.remaining > 0){
        html += `<tr><th colspan="6">Còn thiếu ${result.remaining} khách do không đủ availability.</th></tr>`;
    }

    document.getElementById(tableId).innerHTML = html;
    document.getElementById(summaryId).innerHTML = `<b>Average: ${money(result.average, currency)}/pax</b>`;

    legAverage[legNo] = result.average;
    legTotal[legNo] = result.total;
    updateRoundTrip();
}

function pickFareByAverage(rows, average){
    return rows
        .filter(r => r.fare <= average)
        .reduce((best, row) => !best || row.fare > best.fare ? row : best, null);
}

function getSelectedFareResult(){
    const ow = pickFareByAverage(legRows[1], legAverage[1]);
    const rt = pickFareByAverage(legRows[2], legAverage[2]);

    return {
        ow,
        rt,
        total: ow && rt ? ow.fare + rt.fare : 0
    };
}

function updateSelectedFare(){
    const summary = document.getElementById("selectedFareSummary");
    if(!summary) return;

    if(legAverage[1] === 0 || legAverage[2] === 0){
        summary.innerText = "Waiting calculation...";
        return;
    }

    const result = getSelectedFareResult();
    selectedFare[1] = result.ow;
    selectedFare[2] = result.rt;

    const owCurrency = getLegCurrency(1);
    const rtCurrency = getLegCurrency(2);
    const owText = result.ow ? `${result.ow.fareClass}\n${money(result.ow.fare, owCurrency)}` : "No lower fare found";
    const rtText = result.rt ? `${result.rt.fareClass}\n${money(result.rt.fare, rtCurrency)}` : "No lower fare found";
    const totalText = result.ow && result.rt ? combinedMoney(result.ow.fare, owCurrency, result.rt.fare, rtCurrency) : "N/A";

    const requestText = currentRequestNo ? `Request No:\n${currentRequestNo}\n\n` : "";

    summary.innerText =
`${requestText}OW Selected:
${owText}

RT Selected:
${rtText}

Round Trip Selected:
${totalText}`;
}

async function processLeg(legNo, selectedCurrency){
    const file = document.getElementById(`imageInput${legNo}`).files[0];

    if(!file){ alert(`Choose image ${legNo}`); return false; }

    const status = document.getElementById(`status${legNo}`);
    status.innerHTML = "Finding highlighted leg...";

    const highlightedRoute = await extractHighlightedRouteFromImage(file);

    status.innerHTML = "OCR Processing...";

    const result = await Tesseract.recognize(file, "eng", {
        preserve_interword_spaces:"1",
        tessedit_char_whitelist:"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_:-.,/ ",
        logger:m => {
            if(m.status && m.progress){
                status.innerText = `${m.status} ${Math.round(m.progress * 100)}%`;
            }
        }
    });

    const text = result.data.text;
    legOCR[legNo] = text;
    document.getElementById(`ocrPreview${legNo}`).innerText = text;

    let ocrCurrency = extractCurrency(text);
    if(!ocrCurrency || ocrCurrency !== selectedCurrency){
        status.innerHTML = "Checking currency area...";
        const imageCurrency = await extractCurrencyFromImage(file);
        if(imageCurrency) ocrCurrency = imageCurrency;
    }

    if(!ocrCurrency){
        alert(`Cannot read OCR currency for leg ${legNo}. Please check the image or choose the correct currency again.`);
        status.innerHTML = "Currency check failed";
        return false;
    }

    if(ocrCurrency !== selectedCurrency){
        alert(`Currency mismatch for leg ${legNo}. OCR reads ${ocrCurrency}, but selected currency is ${selectedCurrency}. Please choose the correct currency and run OCR again.`);
        status.innerHTML = "Currency mismatch";
        return false;
    }

    const currency = selectedCurrency;
    legCurrency[legNo] = currency;

    const route = highlightedRoute || extractRoute(text);
    legRoute[legNo] = route;
    document.getElementById(`route${legNo}`).innerText = route;

    const rows = extractRows(text);
    legRows[legNo] = rows;
    renderParsedTable(`parsedTable${legNo}`, rows, currency);

    const paxNeeded = Number(document.getElementById("paxInput").value);
    const calc = calculateFromRows(rows, paxNeeded);

    renderResult(`resultTable${legNo}`, `summary${legNo}`, calc, legNo);

    status.innerHTML = "Done";
    return true;
}

async function processBoth(){
    setTelegramStatus("");
    const selectedCurrency = requireSelectedCurrency();
    if(!selectedCurrency) return;

    const ok1 = await processLeg(1, selectedCurrency);
    if(!ok1) return;

    const ok2 = await processLeg(2, selectedCurrency);
    if(!ok2) return;

    const record = await saveCurrentLog();
    if(record){
        currentRequestNo = record.requestNo;
        updateSelectedFare();
        await sendTelegramNotification(record);
    }
}

function updateRoundTrip(){
    if(legAverage[1] === 0 || legAverage[2] === 0) return;

    const pax = document.getElementById("paxInput").value;
    const owCurrency = getLegCurrency(1);
    const rtCurrency = getLegCurrency(2);
    const currencyText = owCurrency === rtCurrency ? owCurrency : `${owCurrency} / ${rtCurrency}`;
    const ow = money(legAverage[1], owCurrency);
    const rt = money(legAverage[2], rtCurrency);
    const roundTrip = combinedMoney(legAverage[1], owCurrency, legAverage[2], rtCurrency);

    document.getElementById("roundTripSummary").innerText =
`Flight:
${legRoute[1]}

${legRoute[2]}

Currency:
${currencyText}

Pax: ${pax}

OW Avg:
${ow}

RT Avg:
${rt}

Round Trip Avg:
${roundTrip}`;

    updateSelectedFare();
}

function copyFinalResult(){
    navigator.clipboard.writeText(buildCopyResultText());
    alert("Copied");
}

function getHistory(){
    if(historyCache) return historyCache;
    return JSON.parse(localStorage.getItem(STORAGE_HISTORY) || "[]");
}

function setHistory(history){
    historyCache = history;
    localStorage.setItem(STORAGE_HISTORY, JSON.stringify(history));
}

function buildCopyResultText(){
    const selectedSummary = document.getElementById("selectedFareSummary").innerText;
    return `${document.getElementById("roundTripSummary").innerText}\n\nSelected Fare Result:\n${selectedSummary}`;
}

function createRequestNo(){
    const nextSequence = Number(localStorage.getItem(STORAGE_REQUEST_SEQUENCE) || "0") + 1;
    localStorage.setItem(STORAGE_REQUEST_SEQUENCE, String(nextSequence));

    return `GPR-OCR-${String(nextSequence).padStart(6, "0")}`;
}

function buildLogRecord(requestNo){
    const pax = document.getElementById("paxInput").value;
    const selected = getSelectedFareResult();
    const owCurrency = getLegCurrency(1);
    const rtCurrency = getLegCurrency(2);

    return {
        id: Date.now(),
        requestNo: requestNo || "",
        datetime: new Date().toLocaleString("vi-VN"),
        user: currentUser,
        flight1: normalizeFlightText(legRoute[1]),
        flight2: normalizeFlightText(legRoute[2]),
        currency1: owCurrency,
        currency2: rtCurrency,
        pax: Number(pax),
        owAvg: recordAmount(legAverage[1], owCurrency),
        rtAvg: recordAmount(legAverage[2], rtCurrency),
        roundTripAvg: owCurrency === rtCurrency ? recordAmount(legAverage[1] + legAverage[2], owCurrency) : 0,
        owSelectedClass: selected.ow ? selected.ow.fareClass : "",
        owSelectedFare: selected.ow ? selected.ow.fare : 0,
        rtSelectedClass: selected.rt ? selected.rt.fareClass : "",
        rtSelectedFare: selected.rt ? selected.rt.fare : 0,
        selectedRoundTripFare: owCurrency === rtCurrency ? selected.total : 0,
        ocrText1: legOCR[1],
        ocrText2: legOCR[2]
    };
}

function getLogSignature(record){
    return JSON.stringify({
        user:record.user,
        flight1:record.flight1,
        flight2:record.flight2,
        currency1:record.currency1,
        currency2:record.currency2,
        pax:record.pax,
        owAvg:record.owAvg,
        rtAvg:record.rtAvg,
        roundTripAvg:record.roundTripAvg,
        owSelectedClass:record.owSelectedClass,
        owSelectedFare:record.owSelectedFare,
        rtSelectedClass:record.rtSelectedClass,
        rtSelectedFare:record.rtSelectedFare,
        selectedRoundTripFare:record.selectedRoundTripFare
    });
}

async function saveCurrentLog(){
    if(legAverage[1] === 0 || legAverage[2] === 0){
        alert("Chưa có đủ kết quả 2 chặng để lưu log.");
        return null;
    }

    const draftRecord = buildLogRecord("");
    const signature = getLogSignature(draftRecord);

    if(signature === lastSavedSignature) return null;

    try{
        const data = await apiRequest("/api/history", {
            method:"POST",
            body:JSON.stringify(draftRecord)
        });

        const record = data.record;
        historyCache = [record].concat(historyCache || getHistory());
        lastSavedSignature = signature;
        renderHistory();
        return record;
    }catch(error){
        if(!isSupabaseMissing(error)){
            console.warn("Supabase history save failed:", error);
        }
    }

    const record = {...draftRecord, requestNo:createRequestNo()};
    const history = getHistory();
    history.unshift(record);
    setHistory(history);
    lastSavedSignature = signature;
    renderHistory();

    return record;
}

function setTelegramStatus(message, type){
    const el = document.getElementById("telegramStatus");
    if(!el) return;

    el.innerText = message || "";
    el.className = "inline-status";

    if(type) el.classList.add(type);
}

async function sendTelegramNotification(record){
    setTelegramStatus("Sending Telegram...");

    try{
        const response = await fetch("/api/telegram", {
            method:"POST",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({
                requestNo:record.requestNo,
                user:record.user,
                datetime:record.datetime,
                text:buildCopyResultText()
            })
        });

        const data = await response.json().catch(() => ({}));

        if(!response.ok){
            throw new Error(data.message || "Cannot send Telegram message.");
        }

        setTelegramStatus("Telegram sent", "ok");
    }catch(error){
        console.warn("Telegram notification failed:", error);
        setTelegramStatus("Telegram not configured", "error");
    }
}

function normalizeFlightText(value){
    return String(value || "")
        .split(/\n/)
        .map(line => normalizeRouteAirportCodes(line))
        .join("\n")
        .trim();
}

function normalizeHistoryRecord(record){
    return {
        ...record,
        flight1:normalizeFlightText(record.flight1),
        flight2:normalizeFlightText(record.flight2)
    };
}

function getHistoryFilterValues(){
    const searchInput = document.getElementById("historySearch");
    const currencyInput = document.getElementById("historyCurrencyFilter");

    return {
        search:String(searchInput ? searchInput.value : "").trim().toLowerCase(),
        currency:String(currencyInput ? currencyInput.value : "").trim().toUpperCase()
    };
}

function getHistoryPageSize(){
    const input = document.getElementById("historyPageSize");
    const value = Number(input ? input.value : 10);
    return [10, 20, 30].includes(value) ? value : 10;
}

function getFilteredHistory(){
    const filters = getHistoryFilterValues();

    return getHistory()
        .filter(record => {
            const normalizedRecord = normalizeHistoryRecord(record);
            const owCurrency = normalizeCurrency(normalizedRecord.currency1);
            const rtCurrency = normalizeCurrency(normalizedRecord.currency2 || normalizedRecord.currency1);
            const matchesCurrency = !filters.currency || owCurrency === filters.currency || rtCurrency === filters.currency;
            const haystack = [
                normalizedRecord.requestNo,
                normalizedRecord.datetime,
                normalizedRecord.user,
                normalizedRecord.pax,
                normalizedRecord.flight1,
                normalizedRecord.flight2,
                record.flight1,
                record.flight2,
                owCurrency,
                rtCurrency
            ].join(" ").toLowerCase();
            const matchesSearch = !filters.search || haystack.includes(filters.search);

            return matchesCurrency && matchesSearch;
        })
        .map(normalizeHistoryRecord);
}

function updateHistoryPager(totalRows, pageRows){
    const pageSize = getHistoryPageSize();
    const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
    const start = totalRows ? ((historyPage - 1) * pageSize) + 1 : 0;
    const end = totalRows ? start + pageRows - 1 : 0;
    const info = document.getElementById("historyPageInfo");
    const prev = document.getElementById("historyPrevBtn");
    const next = document.getElementById("historyNextBtn");

    if(info) info.innerText = `Page ${historyPage}/${totalPages} - ${start}-${end} of ${totalRows}`;
    if(prev) prev.disabled = historyPage <= 1;
    if(next) next.disabled = historyPage >= totalPages;
}

function updateHistoryFilters(resetPage){
    if(resetPage) historyPage = 1;
    renderHistory(false);
}

function changeHistoryPage(delta){
    historyPage += delta;
    renderHistory(false);
}

async function renderHistory(refresh = true){
    const table = document.getElementById("historyTable");
    if(!table) return;

    if(refresh || !historyCache){
        try{
            const data = await apiRequest("/api/history", {method:"GET"});
            historyCache = data.history || [];
        }catch(error){
            if(!isSupabaseMissing(error) && error.status !== 401){
                table.innerHTML = `<tr><th>History</th></tr><tr><td>${escapeHtml(error.message || "Cannot load history.")}</td></tr>`;
                return;
            }
            historyCache = historyCache || null;
        }
    }

    let html = `<tr><th>Request No</th><th>DateTime</th><th>User</th><th>Pax</th><th>Flight 1</th><th>Flight 2</th><th>OW Avg</th><th>RT Avg</th><th>Round Trip Avg</th><th>Selected Total</th><th>Action</th></tr>`;
    const filteredHistory = getFilteredHistory();
    const pageSize = getHistoryPageSize();
    const totalPages = Math.max(1, Math.ceil(filteredHistory.length / pageSize));
    historyPage = Math.min(Math.max(1, historyPage), totalPages);
    const pageStart = (historyPage - 1) * pageSize;
    const pageRows = filteredHistory.slice(pageStart, pageStart + pageSize);

    if(!pageRows.length){
        html += `<tr><td colspan="11">No history records match the current filters.</td></tr>`;
    }

    pageRows.forEach(r => {
        const owCurrency = normalizeCurrency(r.currency1);
        const rtCurrency = normalizeCurrency(r.currency2 || r.currency1);
        const sameCurrency = canCombineCurrencies(owCurrency, rtCurrency);
        const roundTripAvgText = sameCurrency ? money(r.roundTripAvg, owCurrency) : CURRENCY_MISMATCH_TEXT;
        const selectedTotalText = sameCurrency && r.selectedRoundTripFare ? money(r.selectedRoundTripFare, owCurrency) : (sameCurrency ? "" : CURRENCY_MISMATCH_TEXT);

        html += `<tr>
            <td>${escapeHtml(r.requestNo || "")}</td>
            <td>${escapeHtml(r.datetime)}</td>
            <td>${escapeHtml(r.user)}</td>
            <td>${r.pax}</td>
            <td>${escapeHtml(r.flight1)}</td>
            <td>${escapeHtml(r.flight2)}</td>
            <td>${money(r.owAvg, owCurrency)}</td>
            <td>${money(r.rtAvg, rtCurrency)}</td>
            <td>${roundTripAvgText}</td>
            <td>${selectedTotalText}</td>
            <td><button onclick="copyHistory(${r.id})">Copy</button></td>
        </tr>`;
    });

    table.innerHTML = html;
    updateHistoryPager(filteredHistory.length, pageRows.length);
}

function copyHistory(id){
    const rawRecord = getHistory().find(r => r.id === id);
    const record = rawRecord ? normalizeHistoryRecord(rawRecord) : null;
    if(!record) return;

    const owCurrency = normalizeCurrency(record.currency1);
    const rtCurrency = normalizeCurrency(record.currency2 || owCurrency);
    const sameCurrency = canCombineCurrencies(owCurrency, rtCurrency);
    const currencyText = sameCurrency ? owCurrency : `${owCurrency} / ${rtCurrency}`;
    const roundTripAvgText = sameCurrency
        ? money(record.roundTripAvg, owCurrency)
        : CURRENCY_MISMATCH_TEXT;
    const selectedTotalText = sameCurrency && record.selectedRoundTripFare
        ? money(record.selectedRoundTripFare, owCurrency)
        : (sameCurrency ? "" : CURRENCY_MISMATCH_TEXT);

    const text =
`Request No:
${record.requestNo || ""}

Created By:
${record.user || ""}

Flight:
${record.flight1}

${record.flight2}

Currency:
${currencyText}

Pax: ${record.pax}

OW Avg:
${money(record.owAvg, owCurrency)}

RT Avg:
${money(record.rtAvg, rtCurrency)}

Round Trip Avg:
${roundTripAvgText}

Selected Fare Result:
OW Selected:
${record.owSelectedClass || ""}
${record.owSelectedFare ? money(record.owSelectedFare, owCurrency) : ""}

RT Selected:
${record.rtSelectedClass || ""}
${record.rtSelectedFare ? money(record.rtSelectedFare, rtCurrency) : ""}

Round Trip Selected:
${selectedTotalText}`;

    navigator.clipboard.writeText(text);
    alert("Copied history record.");
}

function exportHistoryJSON(){
    const blob = new Blob([JSON.stringify(getHistory().map(normalizeHistoryRecord), null, 2)], {type:"application/json"});
    downloadBlob(blob, "vj_fare_ocr_history.json");
}

function importHistoryJSONPrompt(){
    document.getElementById("historyImportFile").click();
}

function importHistoryJSON(event){
    const file = event.target.files[0];
    if(!file) return;

    const reader = new FileReader();

    reader.onload = function(e){
        try{
            const imported = JSON.parse(e.target.result);

            if(!Array.isArray(imported)){
                alert("Invalid JSON file.");
                return;
            }

            setHistory(imported.concat(getHistory()));
            renderHistory();
            alert("Imported.");
        }catch(err){
            alert("Cannot import JSON.");
        }
    };

    reader.readAsText(file);
}

function exportHistoryExcel(){
    const rows = getHistory().map(normalizeHistoryRecord).map(r => ({
        Request_No:r.requestNo,
        DateTime:r.datetime,
        User:r.user,
        Pax:r.pax,
        Flight1:r.flight1,
        Flight2:r.flight2,
        Currency1:r.currency1,
        Currency2:r.currency2,
        OW_Avg:r.owAvg,
        RT_Avg:r.rtAvg,
        RoundTrip_Avg:r.roundTripAvg,
        OW_Selected_Class:r.owSelectedClass,
        OW_Selected_Fare:r.owSelectedFare,
        RT_Selected_Class:r.rtSelectedClass,
        RT_Selected_Fare:r.rtSelectedFare,
        Selected_RoundTrip_Fare:r.selectedRoundTripFare,
        OCR_Text_1:r.ocrText1,
        OCR_Text_2:r.ocrText2
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(wb, ws, "Fare History");
    XLSX.writeFile(wb, "vj_fare_ocr_history.xlsx");
}

function downloadBlob(blob, filename){
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = filename;
    a.click();

    URL.revokeObjectURL(url);
}

function escapeHtml(value){
    return String(value ?? "")
        .replace(/&/g,"&amp;")
        .replace(/</g,"&lt;")
        .replace(/>/g,"&gt;")
        .replace(/"/g,"&quot;")
        .replace(/'/g,"&#039;");
}

function escapeAttr(value){
    return String(value ?? "")
        .replace(/&/g,"&amp;")
        .replace(/</g,"&lt;")
        .replace(/>/g,"&gt;")
        .replace(/"/g,"&quot;")
        .replace(/\\/g,"\\\\")
        .replace(/'/g,"\\'");
}
