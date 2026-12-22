// Run inside the worker container with --network=none. Only loopback is needed.
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn, execFileSync } from "node:child_process";
import assert from "node:assert/strict";

const secret = crypto.randomUUID();
const tone = execFileSync("ffmpeg", ["-loglevel","error","-f","lavfi","-i","sine=duration=1","-f","wav","pipe:1"]);
const video = execFileSync("ffmpeg", ["-loglevel","error","-f","lavfi","-i","color=blue:s=160x120:d=1","-c:v","mpeg4","-f","avi","pipe:1"]);
const queue = [
  ["audio","wav","mp3",tone],["video","avi","mp4",video],["audio","wav","wav",tone],
  ["document","txt","pdf",Buffer.from("Convertiva test document")],
].map(([tool,ext,format,bytes],i)=>({
  bytes, job:{id:"job_"+i,attempt:2,task:{engine:tool==="document"?"libreoffice":"ffmpeg",tool,output_format:format,options:{}},
    inputFiles:[{fileName:"input."+ext, size:bytes.length, downloadUrl:"/input/"+i}]},
}));
const results = new Set();
const done = Promise.withResolvers();
const server = createServer(async (req,res)=>{
  try {
    assert.equal(req.headers.authorization,"Bearer "+secret);
    const path = req.url;
    if (path.startsWith("/input/")) return res.end(queue[Number(path.split("/").pop())].bytes);
    const body = new Response(req,{headers:{"content-type":req.headers["content-type"] || ""}});
    res.setHeader("content-type","application/json");
    if (path.endsWith("/claim")) {
      const {tools} = await body.json();
      const match = queue.find(row=>!row.claimed && tools.includes(row.job.task.tool));
      if (match) match.claimed=true;
      return res.end(JSON.stringify({data:{claimed:!!match,job:match?.job}}));
    }
    assert.equal(req.headers["x-job-attempt"],"2");
    assert.ok(path.endsWith("/outputs"), "Conversion failed: " + path);
    const row = queue.find(row=>path.includes("/"+row.job.id+"/"));
    const file = (await body.formData()).get("files");
    const bytes = Buffer.from(await file.arrayBuffer());
    const format = row.job.task.output_format;
    assert.ok(bytes.length>100);
    if (format==="pdf") assert.ok(bytes.toString("ascii",0,5)==="%PDF-");
    else {
      const probe = execFileSync("ffprobe",["-v","error","-show_entries","format=format_name","-of","csv=p=0","pipe:0"],{input:bytes});
      assert.ok(probe.toString().includes(format));
    }
    console.log(row.job.task.tool,format,bytes.length,"bytes verified");
    results.add(row.job.id);
    res.end(JSON.stringify({data:{}}));
    if (results.size===queue.length) done.resolve();
  } catch (error) { res.writeHead(500).end(); done.reject(error); }
});
server.listen(0,"127.0.0.1");
await once(server,"listening");
const env = {...process.env, CONVERSION_API_BASE_URL:"http://127.0.0.1:"+server.address().port,
  CONVERSION_WORKER_SECRET:secret, MEDIA_WORKER_ENABLE_PROCESSING:"true", MEDIA_WORKER_POLL_SECONDS:"1"};
const children = [spawn("media-worker",[],{env,stdio:"inherit"}),spawn("node",["office.mjs"],{env,stdio:"inherit"})];
children.forEach(child=>child.on("error",done.reject));
const timeout=setTimeout(()=>done.reject(Error("Worker smoke test timed out")),90000);
try { await done.promise; }
finally {
  clearTimeout(timeout);
  children.forEach(child=>child.kill());
  server.closeAllConnections();
  server.close();
}
