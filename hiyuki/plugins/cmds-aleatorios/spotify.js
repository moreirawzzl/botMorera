const musicas=require('../../arquivos/js/musicas')
module.exports={
 name:'spotify',
 description:'Pesquisa músicas no Spotify ou consulta uma faixa pelo link.',
 execute:ctx=>musicas.execute(ctx,'spotify')
}
