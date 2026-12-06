// Worker 入口：/api/* 走后端逻辑，其余请求交给静态资源。
import { handleJudge } from './judge.js';
import { handleRecords } from './records.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/judge') return handleJudge(request, env);
    if (url.pathname === '/api/records') return handleRecords(request, env);

    return env.ASSETS.fetch(request);
  }
};
