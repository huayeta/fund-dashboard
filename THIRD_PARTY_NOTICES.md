# 第三方声明

## TiantianFundApi

`lib/tiantian.js` 的天天基金数据接口请求方式、公共 App 参数、`validmark` 请求头、`jjxqy1_2` 字段列表及六个接口的对应关系，改写自 **TiantianFundApi v1.0.3**：

- 来源：<https://github.com/kouchao/TiantianFundApi>
- 原项目参考文件：`src/module/jjxqy1_2.js`、`src/module/jjxqy2.js`、`src/module/fundMNHisNetList.js`、`src/module/fundSearch.js`、`src/module/myQQStock.js`、`src/module/mySinaFundValuation.js`、`src/utils/index.js`
- 迁入方式：仅取看板用到的六个数据请求，将 axios/Koa 调用改为 Node.js 原生 `fetch`（腾讯行情与新浪估值使用 `TextDecoder('gbk')` 解码）；未迁入其余排名、二维码、文档转换或 WebSocket 功能。
- 许可：MIT License（原项目仓库的 `LICENSE` 文件）

```text
MIT License

Copyright (c) 2021 kouchao

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 天天基金数据

基金数据由本项目直接向天天基金相关公开接口请求，数据与接口本身归原数据提供方所有。本项目不保证第三方接口的长期稳定性和数据准确性；展示结果仅供学习研究，不构成投资建议。
