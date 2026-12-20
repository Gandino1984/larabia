# nginx-proxy per-host rules for the API (api.larabiamag.com).
#
# Lives OUTSIDE the repo on the VPS: /etc/nginx/vhost.d/api.larabiamag.com
# inside the nginx-proxy container (volume docker_vps_deployer_vhost); this is
# the copy to put there. nginx-proxy includes it inside the API's server
# block. See README › Upload sizes.
#
# Every request to the API: 60 MB at most — the biggest uploads are 50 MB
# images (comic panels, paisaje images). nginx keeps a request body on its
# disk until it is whole, so without a cap anyone could fill the disk.
client_max_body_size 60m;

# Paisaje sonoro uploads: no size limit (the editor's audio can be hours
# long). They are passed straight through to the API as they arrive instead
# of being kept on the proxy's disk, and the API refuses anyone who isn't on
# the magazine team before reading anything (paisaje_api_controller
# creatorOnly). Node allows 4 hours per request (back-end/index.js).
location /paisaje/ {
    client_max_body_size 0;
    proxy_request_buffering off;
    proxy_pass http://api.larabiamag.com;
    set $upstream_keepalive true;
}
