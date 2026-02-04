const http = require("http");
const fs = require("fs");
const url = require("url");
const querystring = require("querystring");
const EventEmitter = require("events");

class MyEmitter extends EventEmitter {}
const myEmitter = new MyEmitter();

/* ================= SUMMARY ================= */
let summary = {
    signup: 0,
    login: 0,
    logout: 0,
    purchase: 0,
    update: 0
};

function getTime() {
    return new Date().toLocaleString();
}

function updateSummaryFile() {
    const content =
`Signup Count: ${summary.signup}
Login Count: ${summary.login}
Logout Count: ${summary.logout}
Purchase Count: ${summary.purchase}
Profile Update Count: ${summary.update}`;
    fs.writeFileSync("summary.txt", content);
}

function logActivity(msg) {
    fs.appendFileSync("activity.log", `[${getTime()}] ${msg}\n`);
}

/* ================= EVENTS ================= */
myEmitter.on("signup", () => { summary.signup++; updateSummaryFile(); });
myEmitter.on("login", () => { summary.login++; updateSummaryFile(); });
myEmitter.on("logout", () => { summary.logout++; updateSummaryFile(); });
myEmitter.on("purchase", () => { summary.purchase++; updateSummaryFile(); });
myEmitter.on("update", () => { summary.update++; updateSummaryFile(); });

/* ================= HELPERS ================= */
function isLoggedIn(req) {
    return req.headers.cookie && req.headers.cookie.includes("user=");
}

function getUser(req) {
    if (!req.headers.cookie) return null;
    return req.headers.cookie.split("=")[1];
}

function serveHTML(res, file) {
    fs.readFile(file, "utf8", (err, data) => {
        if (err) return res.end("Server Error");
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(data);
    });
}

/* ================= CART ================= */
function getCart() {
    if (!fs.existsSync("cart.json")) fs.writeFileSync("cart.json", "{}");
    return JSON.parse(fs.readFileSync("cart.json"));
}

function saveCart(cart) {
    fs.writeFileSync("cart.json", JSON.stringify(cart, null, 2));
}

/* ================= SERVER ================= */
const server = http.createServer((req, res) => {
    const parsedUrl = url.parse(req.url, true);

    /* -------- STATIC CSS -------- */
    if (req.method === "GET" && parsedUrl.pathname === "/style.css") {
        fs.readFile("./public/style.css", (err, data) => {
            res.writeHead(200, { "Content-Type": "text/css" });
            res.end(data);
        });
        return;
    }

    /* -------- GET ROUTES -------- */
    if (req.method === "GET") {

        if (parsedUrl.pathname === "/") {
            return serveHTML(res, "./views/login.html");
        }

        if (parsedUrl.pathname === "/login") {
            return serveHTML(res, "./views/login.html");
        }

        if (parsedUrl.pathname === "/signup") {
            return serveHTML(res, "./views/signup.html");
        }

        if (parsedUrl.pathname === "/home") {
            if (!isLoggedIn(req)) {
                res.writeHead(302, { Location: "/login" });
                return res.end();
            }
            return serveHTML(res, "./views/home.html");
        }

        if (parsedUrl.pathname === "/cart") {
            if (!isLoggedIn(req)) {
                res.writeHead(302, { Location: "/login" });
                return res.end();
            }

            const email = getUser(req);
            const cart = getCart();
            const items = cart[email] || [];
            let total = 0;

            let html = `<h1>Your Cart</h1><ul>`;
            items.forEach((item, i) => {
                total += Number(item.price);
                html += `
                <li>
                    ${item.product} - Rs ${item.price}
                    <form method="POST" action="/remove-from-cart" style="display:inline">
                        <input type="hidden" name="index" value="${i}">
                        <button type="submit">Remove</button>
                    </form>
                </li>`;
            });

            html += `
            </ul>
            <h3>Total: Rs ${total}</h3>

            <form method="POST" action="/purchase">
                <button type="submit">Buy Now</button>
            </form>

            <br><a href="/home">Back</a>`;

            res.writeHead(200, { "Content-Type": "text/html" });
            return res.end(html);
        }

        if (parsedUrl.pathname === "/profile") {
            if (!isLoggedIn(req)) {
                res.writeHead(302, { Location: "/login" });
                return res.end();
            }

            const email = getUser(req);
            const users = JSON.parse(fs.readFileSync("users.json"));
            const user = users.find(u => u.email === email);

            const html = `
            <h1>My Account</h1>
            <p><strong>Name:</strong> ${user.name}</p>
            <p><strong>Email:</strong> ${user.email}</p>

            <h3>Update Name</h3>
            <form method="POST" action="/update">
                <input type="text" name="name" required>
                <button type="submit">Update</button>
            </form>

            <br><a href="/home">Back</a>
            `;

            res.writeHead(200, { "Content-Type": "text/html" });
            return res.end(html);
        }

        if (parsedUrl.pathname === "/logout") {
            myEmitter.emit("logout");
            logActivity(`Logout: ${getUser(req)}`);

            res.writeHead(302, {
                "Set-Cookie": "user=; Max-Age=0",
                Location: "/login"
            });
            return res.end();
        }
    }

    /* -------- POST ROUTES -------- */
    if (req.method === "POST") {
        let body = "";
        req.on("data", chunk => body += chunk);
        req.on("end", () => {
            const data = querystring.parse(body);

            if (parsedUrl.pathname === "/signup") {
                let users = JSON.parse(fs.readFileSync("users.json"));
                users.push({ name: data.name, email: data.email, password: data.password });
                fs.writeFileSync("users.json", JSON.stringify(users, null, 2));

                myEmitter.emit("signup");
                logActivity(`Signup: ${data.email}`);

                res.writeHead(302, { Location: "/login" });
                return res.end();
            }

            if (parsedUrl.pathname === "/login") {
                let users = JSON.parse(fs.readFileSync("users.json"));
                const user = users.find(u => u.email === data.email && u.password === data.password);
                if (!user) return res.end("Invalid credentials");

                myEmitter.emit("login");
                logActivity(`Login: ${data.email}`);

                res.writeHead(302, {
                    "Set-Cookie": `user=${data.email}`,
                    Location: "/home"
                });
                return res.end();
            }

            if (parsedUrl.pathname === "/add-to-cart") {
                const cart = getCart();
                const email = getUser(req);
                if (!cart[email]) cart[email] = [];

                cart[email].push({ product: data.product, price: data.price });
                saveCart(cart);

                logActivity(`Added to cart: ${data.product}`);
                res.writeHead(302, { Location: "/home" });
                return res.end();
            }

            if (parsedUrl.pathname === "/remove-from-cart") {
                const cart = getCart();
                const email = getUser(req);
                cart[email].splice(data.index, 1);
                saveCart(cart);

                res.writeHead(302, { Location: "/cart" });
                return res.end();
            }

            if (parsedUrl.pathname === "/purchase") {
                const email = getUser(req);
                const cart = getCart();
                const items = cart[email] || [];

                if (items.length === 0) return res.end("Cart empty");

                let purchases = [];
                if (fs.existsSync("purchases.json")) {
                    purchases = JSON.parse(fs.readFileSync("purchases.json"));
                }

                purchases.push({
                    user: email,
                    items: items,
                    date: getTime()
                });

                fs.writeFileSync("purchases.json", JSON.stringify(purchases, null, 2));

                delete cart[email];
                saveCart(cart);

                myEmitter.emit("purchase");
                logActivity(`Purchase completed by ${email}`);

                res.writeHead(302, { Location: "/home" });
                return res.end();
            }

            if (parsedUrl.pathname === "/update") {
                let users = JSON.parse(fs.readFileSync("users.json"));
                const email = getUser(req);

                users = users.map(u => {
                    if (u.email === email) u.name = data.name;
                    return u;
                });

                fs.writeFileSync("users.json", JSON.stringify(users, null, 2));

                myEmitter.emit("update");
                logActivity(`Profile updated: ${email}`);

                res.writeHead(302, { Location: "/profile" });
                return res.end();
            }
        });
        return;
    }

    res.writeHead(404);
    res.end("404");
});

server.listen(3000, () => {
    console.log("Server running at http://localhost:3000");
});
