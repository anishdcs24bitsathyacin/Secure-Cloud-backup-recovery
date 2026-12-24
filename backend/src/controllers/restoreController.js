const {pool}=require('../config/db');
exports.list=async(req,res)=>{
  try{const [rows]=await pool.execute(`SELECT r.*,b.name AS backup_name FROM restore_requests r
    JOIN backup_jobs b ON b.id=r.backup_id WHERE r.user_id=? ORDER BY r.requested_at DESC`,[req.user.id]);res.json(rows);}
  catch(e){res.status(500).json({message:'Could not load restore requests.'});}
};
exports.create=async(req,res)=>{
  try{
    const {backup_id,restore_target}=req.body;
    if(!backup_id||!restore_target) return res.status(400).json({message:'Backup and restore target are required.'});
    const [owned]=await pool.execute('SELECT id FROM backup_jobs WHERE id=? AND user_id=?',[backup_id,req.user.id]);
    if(!owned.length) return res.status(404).json({message:'Backup job not found.'});
    const [r]=await pool.execute('INSERT INTO restore_requests(user_id,backup_id,restore_target) VALUES(?,?,?)',[req.user.id,backup_id,restore_target]);
    res.status(201).json({id:r.insertId,message:'Restore request submitted.'});
  }catch(e){res.status(500).json({message:'Could not create restore request.'});}
};
