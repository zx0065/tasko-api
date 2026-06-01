/**
 * Tasko AI 提取 API 服务 - Render 部署版
 */

const http = require('http');
const https = require('https');

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.DEEPSEEK_API_KEY || 'YOUR_API_KEY_HERE';
const MODEL = 'deepseek-chat';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Content-Type': 'application/json; charset=utf-8'
};

const EXTRACT_PROMPT = `你是一个任务信息提取助手。从用户输入的课程大纲或群通知中提取所有任务信息。

请严格按照以下 JSON 格式返回，不要包含任何其他文字：
{
    "tasks": [
        {
            "name": "任务名称（如：高等数学期末考试）",
            "date": "YYYY-MM-DD 格式的日期",
            "weight": 成绩占比数字（如30表示30%）,
            "hours": 预估耗时小时数
        }
    ]
}

提取规则：
1. 识别考试、作业、论文、实验报告等任务
2. 提取截止日期，转换为 YYYY-MM-DD 格式
3. 提取成绩占比（如"占30%"、"30%"、"占比三成"都转为30）
4. 预估耗时根据任务类型合理推断（考试12h，论文10h，作业6h等）
5. 如果某字段无法从原文中提取，不要编造！
   - 如果原文没有提到成绩占比，weight 设为 null
   - 如果原文没有提到预估时间，hours 设为 null
6. 日期年份默认为当前年份（2026年）

用户输入：`;

const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(200, corsHeaders); res.end(); return; }
    if (req.method === 'GET' && req.url === '/health') { res.writeHead(200, corsHeaders); res.end(JSON.stringify({ status: 'ok', model: MODEL })); return; }

    if (req.method === 'POST' && req.url === '/api/extract') {
        try {
            const body = await readBody(req);
            const { text } = JSON.parse(body);
            if (!text || text.trim().length === 0) { res.writeHead(400, corsHeaders); res.end(JSON.stringify({ error: '请提供要提取的文本' })); return; }

            const result = await callDeepSeek(EXTRACT_PROMPT + text);
            let tasks = [];
            try { const m = result.match(/\{[\s\S]*\}/); if (m) tasks = JSON.parse(m[0]).tasks || []; } catch (e) { console.error('JSON 解析失败:', e); }
            tasks = tasks.map((t, i) => ({ id: 'ai_' + Date.now() + '_' + i, name: t.name || '未命名任务', date: t.date || getDefaultDate(), weight: t.weight || null, hours: t.hours || null }));
            res.writeHead(200, corsHeaders); res.end(JSON.stringify({ tasks }));
        } catch (error) { console.error('处理请求失败:', error); res.writeHead(500, corsHeaders); res.end(JSON.stringify({ error: error.message })); }
        return;
    }
    res.writeHead(404, corsHeaders); res.end(JSON.stringify({ error: 'Not found' }));
});

function readBody(req) { return new Promise((resolve, reject) => { let body = ''; req.on('data', chunk => body += chunk); req.on('end', () => resolve(body)); req.on('error', reject); }); }

function callDeepSeek(prompt) {
    return new Promise((resolve, reject) => {
        const requestBody = JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: prompt }], temperature: 0.1, max_tokens: 2048 });
        const options = { hostname: 'api.deepseek.com', port: 443, path: '/chat/completions', method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + API_KEY, 'Content-Length': Buffer.byteLength(requestBody) } };
        const req = https.request(options, (res) => { let data = ''; res.on('data', chunk => data += chunk); res.on('end', () => { try { const json = JSON.parse(data); if (json.error) reject(new Error(json.error.message)); else resolve(json.choices?.[0]?.message?.content || ''); } catch (e) { reject(e); } }); });
        req.on('error', reject); req.setTimeout(30000, () => { req.destroy(); reject(new Error('请求超时')); }); req.write(requestBody); req.end();
    });
}

function getDefaultDate() { const now = new Date(); now.setMonth(now.getMonth() + 1); return now.toISOString().split('T')[0]; }

server.listen(PORT, () => { console.log(`✅ Tasko API 服务已启动，端口: ${PORT}`); });
