# REINS Mapper - Server Setup Guide

このガイドは、社内の共有PCでツールをホストし、全員で利用するための設定手順です。

## 1. ホストPCの準備
- **Java 17以上**: [Adoptium](https://adoptium.net/) などからインストール。
- **PostgreSQL**: [PostgreSQL.org](https://www.postgresql.org/) からインストール。
- **固定IPアドレス**: PCのIPアドレスが変動しないよう設定してください（例: `192.168.1.10`）。

## 2. データベース設定
1. `reins_mapper` という名前でデータベースを作成します。
2. 他のPCから接続を許可する場合、PostgreSQLの `pg_hba.conf` と `postgresql.conf` の設定が必要です。

## 3. アプリケーションの配置
1. `release` フォルダをホストPCにコピーします。
2. `ReinsMapperApp_v1.jar` が最新であることを確認します。
3. `start_app_v1.bat` を実行して、ポート9090でサーバーが起動することを確認します。

## 4. ネットワーク（ファイアウォール）設定
1. Windowsの「ファイアウォール」設定を開きます。
2. 「詳細設定」→「受信の規則」→「新しい規則」。
3. 「ポート」を選択し、**TCP 9090** を許可します。

## 5. 全員への共有
同じ会社のWi-Fi/LANに繋がっているメンバーに、以下のURLを共有してください：
`http://[ホストPCのIPアドレス]:9090`
