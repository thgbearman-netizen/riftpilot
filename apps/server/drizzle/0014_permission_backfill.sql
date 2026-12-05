INSERT INTO roles (community_id, name, permissions, position)
SELECT c.id, 'Owner', 2047, 0 FROM communities c ON CONFLICT DO NOTHING;
INSERT INTO roles (community_id, name, permissions, position)
SELECT c.id, 'Admin', 2047, 1 FROM communities c ON CONFLICT DO NOTHING;
INSERT INTO roles (community_id, name, permissions, position)
SELECT c.id, 'Moderator', 143, 2 FROM communities c ON CONFLICT DO NOTHING;
INSERT INTO member_roles (community_id, user_id, role_id)
SELECT cm.community_id, cm.user_id, r.id FROM community_members cm JOIN roles r ON r.community_id = cm.community_id AND r.name = CASE WHEN cm.role = 'owner' THEN 'Owner' WHEN cm.role = 'admin' THEN 'Admin' WHEN cm.role = 'moderator' THEN 'Moderator' ELSE 'Member' END WHERE cm.role <> 'member' ON CONFLICT DO NOTHING;
