const musicas=require('../../arquivos/js/musicas')
module.exports={
 name:'spotify',
 description:'Pesquisa músicas por nome ou link do Spotify. Escolha com .spotify 1 para receber o áudio via YouTube.',
 execute:ctx=>musicas.execute(ctx,'spotify')
}
