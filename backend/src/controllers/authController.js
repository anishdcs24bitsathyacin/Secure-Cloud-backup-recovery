const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const {pool} = require('../config/db');

exports.register = async (req,res) => {
  try {
    const {name,email,password} = req.body;
    if (!name || !email || !password || password.length < 8)
      return res.status(400).json({message:'Name, email, and password (8+ characters) are required.'});
    const [existing] = await pool.execute('SELECT id FROM users WHERE email=?',[email.toLowerCase()]);
    if (existing.length) return res.status(409).json({message:'Email is already registered.'});
    const hash = await bcrypt.hash(password,12);
    const [result] = await pool.execute('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)',
      [name.trim(),email.toLowerCase(),hash]);
    res.status(201).json({message:'Account created.',user:{id:result.insertId,name,email:email.toLowerCase()}});
  } catch (e) { res.status(500).json({message:'Could not register account.'}); }
};
exports.login = async (req,res) => {
  try {
    const {email,password} = req.body;
    const [rows] = await pool.execute('SELECT id,name,email,password_hash,role FROM users WHERE email=?',[String(email||'').toLowerCase()]);
    if (!rows.length || !(await bcrypt.compare(password||'',rows[0].password_hash)))
      return res.status(401).json({message:'Invalid email or password.'});
    const u=rows[0], token=jwt.sign({id:u.id,name:u.name,email:u.email,role:u.role},process.env.JWT_SECRET,{expiresIn:process.env.JWT_EXPIRES_IN||'8h'});
    res.json({token,user:{id:u.id,name:u.name,email:u.email,role:u.role}});
  } catch (e) { res.status(500).json({message:'Login failed.'}); }
};
