# FutTahmin kurulumu

Node.js 22.5 veya üzerini kullanın. Yalnızca `site/` dizinini statik web kökü olarak sunun. `server.mjs` ve `private-data/` bu dizinin dışında kalır. Nginx üzerinde `/api/` isteklerini yerel Node servisine yönlendirin.

İlk yönetici hesabını sunucu terminalinde oluşturun. Komut yalnızca yönetici bulunmadığında ve kullanıcı adı boşta olduğunda çalışır. İlk parolanız en az 12 karakter olsun.

```bash
read -rsp 'İlk yönetici parolası: ' FUTTAHMIN_SETUP_PASS
printf '\n'
printf '%s' "$FUTTAHMIN_SETUP_PASS" | node server.mjs setup-admin yonetici --password-stdin
unset FUTTAHMIN_SETUP_PASS
node server.mjs
```

Site, hesap oturumlarında gerekli oturum çerezini kullanır. Paket boş bir veritabanıyla açılır. Geliştirmede HTTP kullanmak için yalnızca yerel serviste `FUTTAHMIN_INSECURE_DEV=1` ayarlayın. Üretimde HTTPS kullanın.
