/*
  ADD BINDING
  type: D1
  Variable Name: DB
  Database: chatroom
*/

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization"
        }
      });
    }
    const url = new URL(req.url)
    const path = url.pathname.split("/").filter(Boolean)
    if(path[0] !== "api"){
      return json({
        "project": "chatroom.ciu.workers.dev",
        "endpoints": {
          "register": "POST /api/register",
          "login": "POST /api/login",
          "rooms": "GET /api/room",
          "create_room": "POST /api/room",
          "room_detail": "GET /api/room/{id}",
          "users_online": "GET /api/user",
          "messages": "GET /api/messages",
          "send_message": "POST /api/messages",
          "delete_message": "DELETE /api/messages/{id}"
        }
      })
    }
    const method = req.method

    // REGISTER
    if(path[1]==="register" && method==="POST"){
        const data=await req.json()
        // cek username sudah ada
        const exist=await env.DB.prepare(`
            SELECT id FROM users WHERE user=?
        `).bind(data.user).first()
        if(exist){ return json({error:"username already exists"}) }
        const token=crypto.randomUUID()
        await env.DB.prepare(`
            INSERT INTO users (user,password,joined,ip,flag,life,token) VALUES (?,?,?,?,?,?,?)
        `).bind(
            data.user,
            data.password,
            Date.now(),
            req.headers.get("CF-Connecting-IP"),
            "user",
            "online",
            token
        ).run()
        return json({token})
    }

	// LOGIN
	if(path[1]==="login" && method==="POST"){
		const data=await req.json()
		const user=await env.DB.prepare(`
			SELECT * FROM users WHERE user=? AND password=?
		`).bind(
			data.user,
			data.password
		).first()
		if(!user){ return json({error:"wrong login"}) }
		const token=crypto.randomUUID()
		await env.DB.prepare(`
			UPDATE users SET token=?,life='online' WHERE id=?
		`).bind(token,user.id).run()
		return json({token})
	}

    // LOGOUT
    if(path[1] === "logout"){
      const token = req.headers.get("Authorization")?.replace("Bearer ","")
      await env.DB.prepare(`
        UPDATE users SET token=NULL, life='offline' WHERE token=?
      `).bind(token).run()
      return json({status:"logout"})
    }

    // ===== USER ONLINE =====
    if (path[1] === "user" && method === "GET") {
      const users = await env.DB.prepare(`
        SELECT id,user,life FROM users WHERE life='online' ORDER BY user
      `).all()
      return json(users.results)
    }

    // ME
    if(path[1]==="me"){
      const user = await auth(req,env)
      if(!user) return json({error:"not logged"})
      return json(user)
    }

    // ROOMS
    if(path[1] === "room"){
      if(method==="GET" && !path[2]){
        const rooms = await env.DB.prepare(`
          SELECT id,room,created_time as time FROM rooms ORDER BY id DESC
        `).all()
        return json(rooms.results)
      }
      if(method==="POST"){
        const user = await auth(req,env)
        const data = await req.json()
        await env.DB.prepare(`
          INSERT INTO rooms (room,created_time) VALUES (?,?)
        `).bind(
        data.room,
        Date.now()
        ).run()
        return json({status:"room created"})
      }
      if(method==="GET" && path[2]){
        const id = path[2]
        const room = await env.DB.prepare(`
          SELECT id,room,created_time as time FROM rooms WHERE id=?
        `).bind(id).first()
        const messages = await env.DB.prepare(`
          SELECT id,user,messages,post_time as time FROM messages WHERE room=? ORDER BY id DESC LIMIT 100
        `).bind(room.room).all()
        room.messages = messages.results
        return json(room)
      }
    }

    // ===== CREATE ROOM =====
    if (path[1] === "room" && method === "POST") {
      const user = await auth(req, env)
      if (!user) return json({ error: "not logged" })
      const data = await req.json()
      if (!data.room) return json({ error: "room name required" })
      await env.DB.prepare(`
        INSERT INTO rooms (room, created_time) VALUES (?,?)
      `).bind(
        data.room,
        Date.now()
      ).run()
      return json({ status: "room created" })
    }

    //BBCODE
    function bbcode(text){
      text = text.replace(/\[b\](.*?)\[\/b\]/gi,"<b>$1</b>")
      text = text.replace(/\[i\](.*?)\[\/i\]/gi,"<i>$1</i>")
      text = text.replace(/\[url\](.*?)\[\/url\]/gi,'<a href="$1" target="_blank">$1</a>')
      text = text.replace(/\[img\](.*?)\[\/img\]/gi,'<img src="$1" width="200">')
      return text
    }

    // MESSAGES
    if(path[1] === "messages"){
      if(method==="POST"){
        const user = await auth(req,env)
        if(!user){ return json({error:"not logged in"}) }
        const data = await req.json()
        await env.DB.prepare(`
          INSERT INTO messages (messages,user,room,post_time) VALUES (?,?,?,?)
        `).bind(
          data.messages,
          user.user,
          data.room,
          Date.now()
        ).run()
        return json({status:"sent"})
      }

      if(method==="GET"){
        const messages = await env.DB.prepare(`SELECT id,messages,user,room,post_time as time FROM messages ORDER BY id DESC LIMIT 100`).all()
        return json(messages.results)
      }

      // DELETE ROOM (ADMIN)
      if(path[1]==="room" && method==="DELETE" && path[2]){
        const user = await auth(req,env)
        if(!user || user.flag!=="admin"){
          return json({error:"admin only"})
        }
        const id = path[2]
        // ambil nama room
        const room = await env.DB.prepare(`SELECT room FROM rooms WHERE id=?`).bind(id).first()
        if(!room) return json({error:"room not found"})
        // hapus semua pesan
        await env.DB.prepare(`DELETE FROM messages WHERE room=?`).bind(room.room).run()
        // hapus room
        await env.DB.prepare(`DELETE FROM rooms WHERE id=?`).bind(id).run()
        return json({status:"room deleted"})
      }

      // CLEAR ROOM CHAT
      if(path[1]==="room" && path[3]==="clear" && method==="DELETE"){
        const user = await auth(req,env)
        if(!user || user.flag!=="admin"){
          return json({error:"admin only"})
        }
        const id = path[2]
        const room = await env.DB.prepare(`SELECT room FROM rooms WHERE id=?`).bind(id).first()
        if(!room) return json({error:"room not found"})
        await env.DB.prepare(`DELETE FROM messages WHERE room=?`).bind(room.room).run()
        return json({status:"chat cleared"})
      }

      // delete multiple (admin)
      if(method==="DELETE" && !path[2]){
        const user = await auth(req,env)
        if(user.flag!=="admin"){ return json({error:"admin only"}) }
        const data = await req.json()
        for(const id of data.ids){
          await env.DB.prepare(`DELETE FROM messages WHERE id=?`).bind(id).run()
        }
        return json({status:"deleted"})
      }

      // delete single
      if(method==="DELETE" && path[2]){
        const user = await auth(req,env)
        if(user.flag!=="admin"){ return json({error:"admin only"}) }
        await env.DB.prepare(`DELETE FROM messages WHERE id=?`).bind(path[2]).run()
        return json({status:"deleted"})
      }
    }
    return json({error:"endpoint not found"})
  }
}

// =====================
// AUTH
// =====================
async function auth(req,env){
  const token = req.headers.get("Authorization")?.replace("Bearer ","")
  if(!token){ return null }
  const user = await env.DB.prepare(`SELECT id,user,flag,life FROM users WHERE token=?`).bind(token).first()
  return user
}

// =====================
// JSON RESPONSE
// =====================
function json(data){
  return new Response(JSON.stringify(data,null,2),{
    headers:{
      "content-type":"application/json",
      "Access-Control-Allow-Origin":"*",
      "Access-Control-Allow-Headers":"Content-Type, Authorization",
      "Access-Control-Allow-Methods":"GET, POST, DELETE, OPTIONS"
    }
  })
}