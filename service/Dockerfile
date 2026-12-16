FROM node:20-alpine

WORKDIR /usr/src/app

ENV NODE_ENV=production

COPY package*.json ./

RUN npm install

COPY . .

RUN mkdir -p /data

EXPOSE 4010

CMD ["node", "index.js"]
