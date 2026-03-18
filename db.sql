/*
  DB Name: chatroom
*/

CREATE TABLE messages (
id INTEGER PRIMARY KEY AUTOINCREMENT,
messages TEXT,
user TEXT,
room TEXT,
post_time INTEGER
)

CREATE TABLE presence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user TEXT,
  last_seen INTEGER
)

CREATE TABLE rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room TEXT UNIQUE,
  created_time INTEGER
)

CREATE TABLE users (
id INTEGER PRIMARY KEY AUTOINCREMENT,
user TEXT UNIQUE,
password TEXT,
token TEXT,
joined INTEGER,
ip TEXT,
flag TEXT,
life TEXT
);