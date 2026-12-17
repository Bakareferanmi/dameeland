-- Old notifications baked the real name into the text. The app now shows the actor's username in front, so strip the name.
UPDATE notifications SET body='started following you' WHERE kind='follow' AND body LIKE '% started following you';
UPDATE notifications SET body='sent you a birthday wish' WHERE kind='birthday' AND body LIKE '% sent you a birthday wish';
UPDATE notifications SET body='started a chat streak with you 🔥' WHERE kind='message' AND body LIKE '% started a chat streak with you%';
UPDATE notifications SET body=substr(body,instr(body,'saved your ')) WHERE kind='message' AND instr(body,' saved your ')>0;
