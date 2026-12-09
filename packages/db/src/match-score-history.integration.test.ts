import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect,it } from "vitest";

// Only an explicitly supplied disposable test environment. The default suite opens no connection.
const url=process.env.TEST_SCORE_HISTORY_DATABASE_URL;
it.skipIf(!url)("grades pre-start calls, ignores a replacement lineup and follows an official correction",async()=>{
  const pool=new pg.Pool({connectionString:url,max:1}),c=await pool.connect();
  const event=`2099grade${randomUUID().replaceAll("-","").slice(0,8)}`,match=`${event}_qm2`;
  const red=["frc1","frc2","frc3"],blue=["frc4","frc5","frc6"];
  try{
    await c.query("BEGIN");
    await c.query("INSERT INTO events_ref(event_key,year,name) VALUES($1,2099,'Test')",[event]);
    await c.query("INSERT INTO matches_ref(match_key,event_key,comp_level,set_number,match_number,red_alliance,blue_alliance) VALUES($1,$2,'qm',1,2,$3,$4)",
      [match,event,JSON.stringify({teamKeys:red,score:-1}),JSON.stringify({teamKeys:blue,score:-1})]);
    await c.query("SET LOCAL ROLE vantage_worker");
    for (const [model,teams,offset] of [["forecast",red,"-1 hour"],["changed",["frc20","frc2","frc3"],"-1 hour"],["late",red,"1 hour"]] as const){
      await c.query(`INSERT INTO reference_score_calls(match_key,model,red,blue,p_red,evidence,signature,called_at)
        VALUES($1,$2,35,30,0.65,$3,'test',now()+$4::interval)`,[match,model,JSON.stringify({redTeams:teams,blueTeams:blue}),offset]);
    }
    await c.query("RESET ROLE");
    const finish=(score:number,winner:string)=>c.query("UPDATE matches_ref SET actual_time=now(),winning_alliance=$2,red_alliance=$3,blue_alliance=$4 WHERE match_key=$1",
      [match,winner,JSON.stringify({teamKeys:red,score}),JSON.stringify({teamKeys:blue,score:30})]);
    const grades=()=>c.query("SELECT model,red,actual_red,exact_score,winner_correct FROM graded_reference_score_calls WHERE match_key=$1",[match]);
    await finish(35,"red");
    expect((await grades()).rows).toEqual([{model:"forecast",red:35,actual_red:35,exact_score:true,winner_correct:true}]);
    await finish(29,"blue");
    expect((await grades()).rows).toEqual([{model:"forecast",red:35,actual_red:29,exact_score:false,winner_correct:false}]);
  }finally{await c.query("ROLLBACK");c.release();await pool.end();}
});
