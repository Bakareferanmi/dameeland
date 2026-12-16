-- Keep replies as standalone comments if their parent is deleted.
ALTER TABLE peek_comments ADD COLUMN parent_id TEXT REFERENCES peek_comments(id) ON DELETE SET NULL;
CREATE INDEX peek_comments_parent ON peek_comments(parent_id);

CREATE TABLE peek_comment_likes (
  comment_id TEXT NOT NULL REFERENCES peek_comments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(comment_id,user_id)
);
CREATE INDEX peek_comment_likes_user ON peek_comment_likes(user_id);
