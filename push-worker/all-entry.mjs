// 全員への配信の入口。データベースは通知専用アカウント（職員の権限なし）で読み書きする。
// 触れる場所は database.rules.json の pushControl の条件だけ。止めるときは pushControl/enabled を false にする。
import {remote,tick} from './index.mjs';
import {login} from './pilot-entry.mjs';
export default {
  async scheduled(controller,env){
    if(env.ENABLED!=='true')return;
    let phase='login';
    try{
      const api=remote(env,await login(env)),now=Date.now();
      phase='processing';
      if(!await api.lock(now)){console.log('push state busy');return;}
      await tick(api,now);
      console.log('push state done '+(46-api.left()));
    }catch(err){
      const text=String(err?.message||'');
      throw Error('push error '+phase+' '+(/^(reader [0-9]{3} [A-Z_a-z]+|identity|database origin|request budget|OAuth [0-9]{3}|database [A-Za-z]+ [0-9]{3})$/.test(text)?text:'unknown'));
    }
  }
};
