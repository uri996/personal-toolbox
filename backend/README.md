# 后端说明

`backend/` 是后端服务的目录，用 Python 编写，目前包含两个功能：汇率比较（`app/exchange_rate/`）和 PDF 转 Word（`app/pdf_to_word/`）。

整个服务只有一个应用入口 `app.main:app`，在 `app/main.py` 里创建。各个功能下的 `api.py` 只提供路由，不能单独运行。

## 启动

进入 `backend/` 目录：

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:CURRENCYBEACON_API_KEY = "你的密钥"   # 可选
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

如果想留在仓库根目录，可以用下面这条等价的命令：

```powershell
backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

启动后，打开 `http://127.0.0.1:8000/api/exchange-rates/AUD` 可以看到汇率接口的返回结果。

## 测试

进入 `backend/` 目录，运行全部后端测试：

```powershell
.\.venv\Scripts\python.exe -m pytest tests -v
```

## 说明

- 汇率接口返回两部分数据：CurrencyBeacon 的市场中间价，以及中国银行、工商银行、建设银行、农业银行、招商银行的公开报价。市场中间价不是银行的成交价，也不是中国人民银行公布的中间价。
- 市场中间价缓存在内存里，有效期 1 小时，用到时才去获取，服务重启后清空。项目没有使用数据库。
- 本地开发时，后端默认只接受来自 `http://localhost:5173` 的请求，可以用 `FRONTEND_ORIGIN` 换成别的地址。部署后，前端的 `/api/*` 请求由 Vercel 转发到后端。
