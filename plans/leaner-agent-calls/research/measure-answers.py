# Read-only: measures answers of the installed 876 MCP server.
import json,subprocess,sys,time,os,select
cmd=sys.argv[1:]; p=subprocess.Popen(cmd,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1)
n=0;T=time.time()
def rpc(m,a=None,note=False,to=20):
  global n
  o={'jsonrpc':'2.0','method':m}
  if a is not None:o['params']=a
  if not note: n+=1;o['id']=n
  p.stdin.write(json.dumps(o)+'\n');p.stdin.flush()
  if note:return
  end=time.time()+to
  while time.time()<end:
    r,_,_=select.select([p.stdout],[],[],1)
    if r:
      l=p.stdout.readline()
      if not l: return {'dead':1}
      d=json.loads(l)
      if d.get('id')==n:return d
  return {'timeout':1}
rpc('initialize',{'protocolVersion':'2025-06-18','capabilities':{},'clientInfo':{'name':'size-check','version':'0'}});rpc('notifications/initialized',{},True)
tl=rpc('tools/list',{});print('%-46s %8s'%('tools/list',len(json.dumps(tl.get('result',{})))))
P='PROJ'
C=[('describe: all','projects_describe',{}),('describe: issue','projects_describe',{'resource':'issue'}),('describe: issue.create','projects_describe',{'resource':'issue','action':'create'}),
('context','projects_context',{}),('context: assignment only','projects_context',{'include':['assignment']}),('context: detail','projects_context',{'view':'detail'}),
('issue.get summary','projects_read',{'resource':'issue','refs':['PROJ-1309']}),('issue.get detail','projects_read',{'resource':'issue','refs':['PROJ-1309'],'view':'detail'}),
('issue.list 10','projects_read',{'resource':'issue','action':'list','filter':{'project':P},'limit':10}),('issue.list 10, 3 fields','projects_read',{'resource':'issue','action':'list','filter':{'project':P},'limit':10,'fields':['identifier','title','status']}),
('goal.get','projects_read',{'resource':'goal','refs':['ms_01a2acb9929576daac479de0456e7824']}),('goal.list 10','projects_read',{'resource':'goal','action':'list','filter':{'projectId':'prj_f4f272425dce430a897ec4d3ba6520fc'},'limit':10}),
('plan.get','projects_read',{'resource':'plan','refs':['wpg_01a2acc232b872f885a44898c94a8b7a']}),('plan.list 50','projects_read',{'resource':'plan','action':'list','filter':{'projectId':'prj_f4f272425dce430a897ec4d3ba6520fc'},'limit':50}),
('run.list 10','projects_read',{'resource':'run','action':'list','filter':{'issue':'PROJ-1309'},'limit':10}),('decision.list 10','projects_read',{'resource':'decision','action':'list','filter':{'projectId':'prj_f4f272425dce430a897ec4d3ba6520fc'},'limit':10}),
('session.list 10','projects_read',{'resource':'session','action':'list','limit':10}),('project.list 10','projects_read',{'resource':'project','action':'list','limit':10}),
('ERR issue.search','projects_read',{'resource':'issue','action':'search','filter':{'q':'usage'}}),('ERR issue.list query','projects_read',{'resource':'issue','action':'list','filter':{'query':'usage'}}),('ERR goal.list project key','projects_read',{'resource':'goal','action':'list','filter':{'project':P}}),('ERR goal.list no project','projects_read',{'resource':'goal','action':'list','filter':{'q':'usage'}}),
('unknown name in fields','projects_read',{'resource':'issue','refs':['PROJ-1309'],'fields':['identifier','goalKeyX']}),
('dry: issue.update status','projects_write',{'resource':'issue','action':'update','dryRun':True,'items':[{'ref':'PROJ-1309','input':{'status':'todo'}}]})]
for name,t,a in C:
  if time.time()-T>55: print('time up at',name);break
  s=time.time();r=rpc('tools/call',{'name':t,'arguments':a});q=r.get('result') or {}
  tx=sum(len(c.get('text','')) for c in q.get('content',[]));st=len(json.dumps(q['structuredContent'])) if 'structuredContent' in q else 0
  first=(q.get('content') or [{}])[0].get('text','')[:0]
  print('%-34s text %6d data %6d  %4.1fs %s'%(name,tx,st,time.time()-s,'ERR' if q.get('isError') else ('' if q else str(r)[:80])))
  if name.startswith(('ERR','unknown')): print('      ',(q.get('content') or [{}])[0].get('text','')[:170].replace('\n',' | '))
p.terminate()
