const {pool}=require('../config/db');

function nextRun(schedule, from=new Date()) {
  const d=new Date(from);
  if(schedule==='Hourly') d.setHours(d.getHours()+1);
  else if(schedule==='Daily') d.setDate(d.getDate()+1);
  else if(schedule==='Weekly') d.setDate(d.getDate()+7);
  else return null;
  return d;
}
async function logActivity(conn,userId,backupId,eventType,message) {
  await conn.execute('INSERT INTO backup_activity(user_id,backup_id,event_type,message) VALUES(?,?,?,?)',[userId,backupId,eventType,message]);
}

exports.list = async (req,res) => {
  try {
    const q=String(req.query.q||'').trim(), status=String(req.query.status||'').trim(), enabled=req.query.enabled;
    let sql='SELECT * FROM backup_jobs WHERE user_id=?', args=[req.user.id];
    if(q){sql+=' AND (name LIKE ? OR source_label LIKE ?)';args.push(`%${q}%`,`%${q}%`);}
    if(status){sql+=' AND status=?';args.push(status);}
    if(enabled==='true'||enabled==='false'){sql+=' AND is_enabled=?';args.push(enabled==='true'?1:0);}
    sql+=' ORDER BY created_at DESC';
    const [rows]=await pool.execute(sql,args); res.json(rows);
  } catch(e){res.status(500).json({message:'Could not load backup jobs.'});}
};

exports.create = async (req,res) => {
  const conn=await pool.getConnection();
  try {
    const {name,source_label,backup_type='Full',schedule_label='Manual',retention_days=30,description=''}=req.body;
    if(!name?.trim()||!source_label?.trim()) return res.status(400).json({message:'Backup name and source are required.'});
    if(!['Full','Incremental','Differential'].includes(backup_type)) return res.status(400).json({message:'Invalid backup type.'});
    if(!['Manual','Hourly','Daily','Weekly'].includes(schedule_label)) return res.status(400).json({message:'Invalid schedule.'});
    const retention=Number(retention_days);
    if(!Number.isInteger(retention)||retention<1||retention>3650) return res.status(400).json({message:'Retention must be between 1 and 3650 days.'});
    await conn.beginTransaction();
    const [r]=await conn.execute('INSERT INTO backup_jobs(user_id,name,source_label,backup_type,schedule_label,status,retention_days,is_enabled,description,next_run_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      [req.user.id,name.trim(),source_label.trim(),backup_type,schedule_label,'Queued',retention,1,String(description||'').trim(),nextRun(schedule_label)]);
    await logActivity(conn,req.user.id,r.insertId,'created',`Backup policy "${name.trim()}" was created.`);
    const [rows]=await conn.execute('SELECT * FROM backup_jobs WHERE id=? AND user_id=?',[r.insertId,req.user.id]);
    await conn.commit(); res.status(201).json(rows[0]);
  } catch(e){await conn.rollback();res.status(500).json({message:'Could not create backup job.'});}
  finally{conn.release();}
};

exports.update = async (req,res) => {
  const conn=await pool.getConnection();
  try {
    const {name,source_label,backup_type,schedule_label,status,retention_days,description}=req.body;
    const allowed=['Queued','Running','Completed','Failed'];
    if(status && !allowed.includes(status)) return res.status(400).json({message:'Invalid status.'});
    if(backup_type && !['Full','Incremental','Differential'].includes(backup_type)) return res.status(400).json({message:'Invalid backup type.'});
    if(schedule_label && !['Manual','Hourly','Daily','Weekly'].includes(schedule_label)) return res.status(400).json({message:'Invalid schedule.'});
    if(retention_days!==undefined&&(!Number.isInteger(Number(retention_days))||Number(retention_days)<1||Number(retention_days)>3650)) return res.status(400).json({message:'Retention must be between 1 and 3650 days.'});
    await conn.beginTransaction();
    const [r]=await conn.execute(`UPDATE backup_jobs SET name=COALESCE(?,name),source_label=COALESCE(?,source_label),
      backup_type=COALESCE(?,backup_type),schedule_label=COALESCE(?,schedule_label),status=COALESCE(?,status),
      retention_days=COALESCE(?,retention_days),description=COALESCE(?,description),
      last_run=IF(?='Completed',NOW(),last_run),next_run_at=CASE WHEN ?='Manual' THEN NULL WHEN ? IS NOT NULL THEN ? ELSE next_run_at END
      WHERE id=? AND user_id=?`,
      [name?.trim()||null,source_label?.trim()||null,backup_type||null,schedule_label||null,status||null,
       retention_days===undefined?null:Number(retention_days),description===undefined?null:String(description),status||'',
       schedule_label||null,schedule_label||null,schedule_label?nextRun(schedule_label):null,req.params.id,req.user.id]);
    if(!r.affectedRows){await conn.rollback();return res.status(404).json({message:'Backup job not found.'});}
    await logActivity(conn,req.user.id,req.params.id,'updated','Backup policy details or status were updated.');
    await conn.commit();res.json({message:'Backup job updated.'});
  } catch(e){await conn.rollback();res.status(500).json({message:'Could not update backup job.'});}
  finally{conn.release();}
};

exports.toggle = async (req,res) => {
  const conn=await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows]=await conn.execute('SELECT id,is_enabled,name FROM backup_jobs WHERE id=? AND user_id=?',[req.params.id,req.user.id]);
    if(!rows.length){await conn.rollback();return res.status(404).json({message:'Backup job not found.'});}
    const enabled=rows[0].is_enabled?0:1;
    await conn.execute("UPDATE backup_jobs SET is_enabled=?,next_run_at=CASE WHEN ?=0 THEN NULL WHEN schedule_label='Hourly' THEN DATE_ADD(NOW(),INTERVAL 1 HOUR) WHEN schedule_label='Daily' THEN DATE_ADD(NOW(),INTERVAL 1 DAY) WHEN schedule_label='Weekly' THEN DATE_ADD(NOW(),INTERVAL 7 DAY) ELSE NULL END WHERE id=? AND user_id=?",[enabled,enabled,req.params.id,req.user.id]);
    await logActivity(conn,req.user.id,req.params.id,enabled?'enabled':'paused',`Backup policy "${rows[0].name}" was ${enabled?'enabled':'paused'}.`);
    await conn.commit();res.json({message:enabled?'Backup policy enabled.':'Backup policy paused.',is_enabled:enabled});
  } catch(e){await conn.rollback();res.status(500).json({message:'Could not change backup policy state.'});}
  finally{conn.release();}
};

// This endpoint queues a run request. It does not copy files; a worker/storage adapter is required for real backups.
exports.runNow = async (req,res) => {
  const conn=await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows]=await conn.execute('SELECT id,name,is_enabled FROM backup_jobs WHERE id=? AND user_id=?',[req.params.id,req.user.id]);
    if(!rows.length){await conn.rollback();return res.status(404).json({message:'Backup job not found.'});}
    if(!rows[0].is_enabled){await conn.rollback();return res.status(409).json({message:'Enable this backup policy before queueing a run.'});}
    await conn.execute("UPDATE backup_jobs SET status='Queued' WHERE id=? AND user_id=?",[req.params.id,req.user.id]);
    await logActivity(conn,req.user.id,req.params.id,'run_queued',`A manual run was queued for "${rows[0].name}".`);
    await conn.commit();res.status(202).json({message:'Manual run request queued. A backup worker is required to execute file copying.',status:'Queued'});
  } catch(e){await conn.rollback();res.status(500).json({message:'Could not queue backup run.'});}
  finally{conn.release();}
};

exports.remove = async (req,res) => {
  const conn=await pool.getConnection();
  try {
    const [rows]=await conn.execute('SELECT name FROM backup_jobs WHERE id=? AND user_id=?',[req.params.id,req.user.id]);
    if(!rows.length)return res.status(404).json({message:'Backup job not found.'});
    await logActivity(conn,req.user.id,req.params.id,'deleted',`Backup policy "${rows[0].name}" was deleted.`);
    await conn.execute('DELETE FROM backup_jobs WHERE id=? AND user_id=?',[req.params.id,req.user.id]);
    res.json({message:'Backup job deleted.'});
  } catch(e){res.status(500).json({message:'Could not delete backup job.'});}
  finally{conn.release();}
};

exports.activity = async (req,res) => {
  try {
    const [rows]=await pool.execute(`SELECT a.id,a.backup_id,a.event_type,a.message,a.created_at,b.name AS backup_name
      FROM backup_activity a LEFT JOIN backup_jobs b ON b.id=a.backup_id
      WHERE a.user_id=? ORDER BY a.created_at DESC LIMIT 20`,[req.user.id]);
    res.json(rows);
  } catch(e){res.status(500).json({message:'Could not load backup activity.'});}
};

exports.stats = async (req,res) => {
  try {
    const [rows]=await pool.execute(`SELECT COUNT(*) total,
      COALESCE(SUM(status='Completed'),0) completed,COALESCE(SUM(status='Running'),0) running,
      COALESCE(SUM(status='Failed'),0) failed,COALESCE(SUM(status='Queued'),0) queued,
      COALESCE(SUM(is_enabled=1),0) activePolicies,COALESCE(SUM(size_mb),0) storageUsedMb
      FROM backup_jobs WHERE user_id=?`,[req.user.id]);
    const [restores]=await pool.execute('SELECT COUNT(*) total FROM restore_requests WHERE user_id=?',[req.user.id]);
    const [activity]=await pool.execute("SELECT COUNT(*) total FROM backup_activity WHERE user_id=? AND event_type='run_queued' AND created_at>=DATE_SUB(NOW(),INTERVAL 24 HOUR)",[req.user.id]);
    res.json({...rows[0],restoreRequests:restores[0].total,runRequests24h:activity[0].total});
  } catch(e){res.status(500).json({message:'Could not load dashboard statistics.'});}
};
